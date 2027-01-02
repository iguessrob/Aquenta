using System;
using System.Collections.Generic;
using AquentaLibrary.Models;
using Dapper;
using Npgsql;

namespace AquentaLibrary.Repositories
{
    public class BillingRepository : GenericRepository<BillingModel>
    {
        private readonly ReportRepository _reportRepository = new ReportRepository();

        public bool AddBilling(BillingModel billing)
        {
            return InsertBilling(billing) > 0;
        }

        public bool DeleteBilling(int id)
        {
            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();

            bool hasPayment = conn.ExecuteScalar<bool>(
                "SELECT EXISTS (SELECT 1 FROM tbl_payment WHERE billingid = @BillingId AND amountpaid > 0);",
                new { BillingId = id }, tx);
            if (hasPayment)
            {
                throw new InvalidOperationException("This bill already has a payment. Undo the payment first.");
            }

            UndoMeterNumber(conn, tx, id);
            conn.Execute("DELETE FROM tbl_payment WHERE billingid = @BillingId;", new { BillingId = id }, tx);
            int affected = conn.Execute("DELETE FROM tbl_billing WHERE billingid = @BillingId;", new { BillingId = id }, tx);
            tx.Commit();
            return affected == 1;
        }

        private const decimal LateFee = 200.00m;

        /// <summary>
        /// The mother meter only tracks water, so its readings are saved without any charge.
        /// </summary>
        private static bool ClearMotherMeterCharges(NpgsqlConnection conn, NpgsqlTransaction? tx, BillingModel billing)
        {
            bool isMotherMeter = conn.ExecuteScalar<bool>(@"
                SELECT EXISTS (
                    SELECT 1
                    FROM tbl_concessioner c
                    WHERE c.concessionerid = @ConcessionerID
                      AND c.accounttype = 'Mother Meter'
                );", new { billing.ConcessionerID }, tx);
            if (!isMotherMeter) return false;

            billing.BillAmount = 0;
            billing.Penalty = 0;
            return true;
        }

        private static void ValidateReadings(BillingModel billing)
        {
            if (billing.PrevReading < 0 || billing.CurrentReading < 0)
            {
                throw new InvalidOperationException("Readings cannot be negative.");
            }
            if (billing.OldMeterFinal.HasValue != billing.NewMeterStart.HasValue)
            {
                throw new InvalidOperationException("Enter both the old meter's final reading and the new meter's starting reading.");
            }
            if (billing.OldMeterFinal.HasValue)
            {
                if (billing.NewMeterStart < 0)
                {
                    throw new InvalidOperationException("Readings cannot be negative.");
                }
                if (billing.OldMeterFinal < billing.PrevReading)
                {
                    throw new InvalidOperationException("The old meter's final reading cannot be lower than the previous reading.");
                }
                if (billing.CurrentReading < billing.NewMeterStart)
                {
                    throw new InvalidOperationException("Present reading cannot be lower than the new meter's starting reading.");
                }
                if (billing.NewMeterNumber?.Trim().Length > 30)
                {
                    throw new InvalidOperationException("The new meter number is too long.");
                }
                return;
            }
            if (billing.CurrentReading < billing.PrevReading)
            {
                throw new InvalidOperationException("Present reading cannot be lower than the previous reading.");
            }
        }

        private sealed class MeterNumbers
        {
            public string? OldMeterNumber { get; set; }
            public string? NewMeterNumber { get; set; }
            public string? CurrentNumber { get; set; }
        }

        /// <summary>
        /// Puts the old meter number back, unless the number was changed again after the replacement.
        /// </summary>
        private static void UndoMeterNumber(NpgsqlConnection conn, NpgsqlTransaction tx, int billingId)
        {
            conn.Execute(@"
                UPDATE tbl_concessioner c
                SET meternumber = b.oldmeternumber
                FROM tbl_billing b
                WHERE b.billingid = @BillingId
                  AND c.concessionerid = b.concessionerid
                  AND b.newmeternumber IS NOT NULL
                  AND c.meternumber = b.newmeternumber;", new { BillingId = billingId }, tx);
        }

        /// <summary>
        /// Keeps the old meter number on the bill and gives the customer the new one.
        /// </summary>
        private static void ApplyMeterNumber(NpgsqlConnection conn, NpgsqlTransaction tx, BillingModel billing)
        {
            var saved = conn.QuerySingle<MeterNumbers>(@"
                SELECT b.oldmeternumber, b.newmeternumber, c.meternumber AS currentnumber
                FROM tbl_concessioner c
                LEFT JOIN tbl_billing b ON b.billingid = @BillingId AND b.concessionerid = c.concessionerid
                WHERE c.concessionerid = @ConcessionerID;",
                new { billing.BillingId, billing.ConcessionerID }, tx);

            billing.NewMeterNumber = billing.OldMeterFinal.HasValue && !string.IsNullOrWhiteSpace(billing.NewMeterNumber)
                ? billing.NewMeterNumber.Trim()
                : null;

            if (billing.NewMeterNumber != saved.NewMeterNumber)
            {
                // Only while the customer still has the number this bill knows about
                bool isCurrent = saved.OldMeterNumber == null
                    || saved.CurrentNumber == (saved.NewMeterNumber ?? saved.OldMeterNumber);
                string? number = billing.NewMeterNumber ?? saved.OldMeterNumber;
                if (isCurrent && number != null)
                {
                    conn.Execute("UPDATE tbl_concessioner SET meternumber = @Number WHERE concessionerid = @ConcessionerID;",
                        new { Number = number, billing.ConcessionerID }, tx);
                }
            }

            billing.OldMeterNumber = billing.OldMeterFinal.HasValue ? saved.OldMeterNumber ?? saved.CurrentNumber : null;
        }

        /// <summary>
        /// The late fee is charged once a second month is unpaid, and only once while it stays unpaid.
        /// </summary>
        private static decimal GetLateFee(NpgsqlConnection conn, NpgsqlTransaction tx, BillingModel billing)
        {
            const string sql = @"
                SELECT COALESCE(BOOL_OR(per.periodend < cur.periodend), FALSE)
                       AND NOT COALESCE(BOOL_OR(b.penalty > 0), FALSE)
                FROM tbl_billing b
                INNER JOIN tbl_period per ON per.periodid = b.periodid
                CROSS JOIN (SELECT periodend FROM tbl_period WHERE periodid = @PeriodId) cur
                WHERE b.concessionerid = @ConcessionerID
                  AND b.billstatus <> 'Partial' -- short payment accepted by the admin
                  AND b.billamount + COALESCE(b.penalty, 0.00)
                      > COALESCE((SELECT SUM(p.amountpaid) FROM tbl_payment p WHERE p.billingid = b.billingid), 0.00);";

            bool applies = conn.ExecuteScalar<bool>(sql, new { billing.PeriodId, billing.ConcessionerID }, tx);
            return applies ? LateFee : 0.00m;
        }

        public IEnumerable<BillingModel> GetAllBilling()
        {
            const string sql = @"
                SELECT
                    b.billingid,
                    b.concessionerid,
                    b.userid,
                    b.periodid,
                    b.prevreading,
                    b.currentreading,
                    (b.currentreading - b.prevreading + b.meterchange) AS consumption,
                    b.oldmeterfinal,
                    b.newmeterstart,
                    b.oldmeternumber,
                    b.newmeternumber,
                    b.billamount,
                    COALESCE(b.penalty, 0.00) AS penalty,
                    COALESCE((SELECT SUM(pm.amountpaid) FROM tbl_payment pm WHERE pm.billingid = b.billingid), 0.00) AS amountpaid,
                    b.billstatus,
                    b.createdat,
                    p.periodstart,
                    p.periodend
                FROM tbl_billing b
                LEFT JOIN tbl_period p ON b.periodid = p.periodid
                ORDER BY b.billingid DESC;";

            using var conn = CreateConnection();
            return conn.Query<BillingModel>(sql);
        }

        public BillingModel GetBillingById(int id)
        {
            const string sql = @"
                SELECT
                    b.billingid,
                    b.concessionerid,
                    b.userid,
                    b.periodid,
                    b.prevreading,
                    b.currentreading,
                    (b.currentreading - b.prevreading + b.meterchange) AS consumption,
                    b.oldmeterfinal,
                    b.newmeterstart,
                    b.oldmeternumber,
                    b.newmeternumber,
                    b.billamount,
                    COALESCE(b.penalty, 0.00) AS penalty,
                    COALESCE((SELECT SUM(pm.amountpaid) FROM tbl_payment pm WHERE pm.billingid = b.billingid), 0.00) AS amountpaid,
                    b.billstatus,
                    b.createdat,
                    p.periodstart,
                    p.periodend
                FROM tbl_billing b
                LEFT JOIN tbl_period p ON b.periodid = p.periodid
                WHERE b.billingid = @BillingId;";

            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<BillingModel>(sql, new { BillingId = id });
        }

        public IEnumerable<BillingModel> GetBillingByConcessionerId(int concessionerId)
        {
            const string sql = @"
                SELECT
                    b.billingid,
                    b.concessionerid,
                    b.userid,
                    b.periodid,
                    b.prevreading,
                    b.currentreading,
                    (b.currentreading - b.prevreading + b.meterchange) AS consumption,
                    b.oldmeterfinal,
                    b.newmeterstart,
                    b.oldmeternumber,
                    b.newmeternumber,
                    b.billamount,
                    COALESCE(b.penalty, 0.00) AS penalty,
                    COALESCE((SELECT SUM(pm.amountpaid) FROM tbl_payment pm WHERE pm.billingid = b.billingid), 0.00) AS amountpaid,
                    b.billstatus,
                    b.createdat,
                    p.periodstart,
                    p.periodend
                FROM tbl_billing b
                INNER JOIN tbl_period p ON b.periodid = p.periodid
                WHERE b.concessionerid = @ConcessionerId
                ORDER BY b.createdat DESC;";

            using var conn = CreateConnection();
            return conn.Query<BillingModel>(sql, new { ConcessionerId = concessionerId });
        }

        public IEnumerable<BillingModel> GetBillingByStatus(string billStatus)
        {
            const string sql = @"
                SELECT
                    b.billingid,
                    b.concessionerid,
                    b.userid,
                    b.periodid,
                    b.prevreading,
                    b.currentreading,
                    (b.currentreading - b.prevreading + b.meterchange) AS consumption,
                    b.oldmeterfinal,
                    b.newmeterstart,
                    b.oldmeternumber,
                    b.newmeternumber,
                    b.billamount,
                    COALESCE(b.penalty, 0.00) AS penalty,
                    COALESCE((SELECT SUM(pm.amountpaid) FROM tbl_payment pm WHERE pm.billingid = b.billingid), 0.00) AS amountpaid,
                    b.billstatus,
                    b.createdat,
                    p.periodstart,
                    p.periodend
                FROM tbl_billing b
                LEFT JOIN tbl_period p ON b.periodid = p.periodid
                WHERE b.billstatus = @BillStatus
                ORDER BY b.createdat DESC;";

            using var conn = CreateConnection();
            return conn.Query<BillingModel>(sql, new { BillStatus = billStatus });
        }

        public int InsertBilling(BillingModel billing)
        {
            const string sql = @"
                INSERT INTO tbl_billing (
                    concessionerid, userid, periodid, prevreading, currentreading,
                    billamount, penalty, billstatus, createdat,
                    oldmeterfinal, newmeterstart, oldmeternumber, newmeternumber
                )
                VALUES (
                    @ConcessionerID, @UserId, @PeriodId, @PrevReading, @CurrentReading,
                    @BillAmount, @Penalty, @BillStatus, @CreatedAt,
                    @OldMeterFinal, @NewMeterStart, @OldMeterNumber, @NewMeterNumber
                )
                RETURNING billingid;";

            var createdAt = billing.CreatedAt == default ? DateTime.Now : billing.CreatedAt;
            ValidateReadings(billing);

            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();

            // Lock the customer so a double click cannot create the same bill twice
            conn.Execute("SELECT 1 FROM tbl_concessioner WHERE concessionerid = @ConcessionerID FOR UPDATE;",
                new { billing.ConcessionerID }, tx);

            bool exists = conn.ExecuteScalar<bool>(
                "SELECT EXISTS (SELECT 1 FROM tbl_billing WHERE concessionerid = @ConcessionerID AND periodid = @PeriodId);",
                new { billing.ConcessionerID, billing.PeriodId }, tx);
            if (exists)
            {
                throw new InvalidOperationException("This concessioner already has a bill for this month. Refresh the page and edit it instead.");
            }

            ClearMotherMeterCharges(conn, tx, billing);
            ApplyMeterNumber(conn, tx, billing);
            var penalty = billing.Penalty;
            if (penalty == 0 && billing.BillAmount > 0)
            {
                penalty = GetLateFee(conn, tx, billing);
            }
            var status = billing.BillAmount + penalty > 0 ? "Unpaid" : "Paid";

            int billingId = conn.QuerySingle<int>(sql, new
            {
                billing.ConcessionerID,
                billing.UserId,
                billing.PeriodId,
                billing.PrevReading,
                billing.CurrentReading,
                billing.BillAmount,
                Penalty = penalty,
                BillStatus = status,
                CreatedAt = createdAt,
                billing.OldMeterFinal,
                billing.NewMeterStart,
                billing.OldMeterNumber,
                billing.NewMeterNumber
            }, tx);
            tx.Commit();
            return billingId;
        }

        public int UpdateBillingSP(BillingModel billing)
        {
            const string sql = @"
                UPDATE tbl_billing
                SET concessionerid = @ConcessionerID,
                    userid = @UserId,
                    periodid = @PeriodId,
                    prevreading = @PrevReading,
                    currentreading = @CurrentReading,
                    oldmeterfinal = @OldMeterFinal,
                    newmeterstart = @NewMeterStart,
                    oldmeternumber = @OldMeterNumber,
                    newmeternumber = @NewMeterNumber,
                    billamount = @BillAmount,
                    penalty = @Penalty,
                    billstatus = CASE
                        WHEN COALESCE((SELECT SUM(p.amountpaid) FROM tbl_payment p WHERE p.billingid = @BillingId), 0.00)
                             >= @BillAmount + @Penalty THEN 'Paid'
                        WHEN billstatus = 'Partial' THEN 'Partial'
                        ELSE 'Unpaid'
                    END,
                    createdat = CASE WHEN @CreatedAt > TIMESTAMP '1900-01-01' THEN @CreatedAt ELSE createdat END
                WHERE billingid = @BillingId;";

            ValidateReadings(billing);

            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();
            var current = LockBill(conn, tx, billing.BillingId);
            bool isMotherMeter = ClearMotherMeterCharges(conn, tx, billing);

            decimal newTotal = billing.BillAmount + billing.Penalty;
            if (!isMotherMeter && newTotal < current.Total && newTotal < current.Paid)
            {
                throw new InvalidOperationException(
                    $"₱{current.Paid:N2} was already paid on this bill, so it cannot be lowered to ₱{newTotal:N2}. Undo the payment first.");
            }

            ApplyMeterNumber(conn, tx, billing);

            int affected = conn.Execute(sql, new
            {
                billing.OldMeterFinal,
                billing.NewMeterStart,
                billing.OldMeterNumber,
                billing.NewMeterNumber,
                billing.BillingId,
                billing.ConcessionerID,
                billing.UserId,
                billing.PeriodId,
                billing.PrevReading,
                billing.CurrentReading,
                billing.BillAmount,
                billing.Penalty,
                billing.CreatedAt
            }, tx);
            tx.Commit();
            return affected;
        }

        private sealed class BillState
        {
            public decimal Total { get; set; }
            public decimal Paid { get; set; }
        }

        private static BillState LockBill(NpgsqlConnection conn, NpgsqlTransaction tx, int billingId)
        {
            // Same lock as payments, so the amounts cannot change while the bill is being edited
            conn.Execute(@"
                SELECT 1 FROM tbl_concessioner
                WHERE concessionerid = (SELECT concessionerid FROM tbl_billing WHERE billingid = @BillingId)
                FOR UPDATE;", new { BillingId = billingId }, tx);

            return conn.QuerySingleOrDefault<BillState>(@"
                SELECT b.billamount + COALESCE(b.penalty, 0.00) AS Total,
                       COALESCE((SELECT SUM(p.amountpaid) FROM tbl_payment p WHERE p.billingid = b.billingid), 0.00) AS Paid
                FROM tbl_billing b
                WHERE b.billingid = @BillingId;", new { BillingId = billingId }, tx)
                ?? throw new InvalidOperationException("Bill not found. Refresh the page and try again.");
        }

        /// <summary>
        /// Lets the admin accept a partial payment as Paid, or take that back.
        /// It only spares the customer the late fee: what is left on the bill is still arrears.
        /// </summary>
        public void SetPaidStatus(int billingId, bool isPaid)
        {
            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();
            var current = LockBill(conn, tx, billingId);

            if (isPaid && current.Paid <= 0)
            {
                throw new InvalidOperationException("This bill has no payment yet. Add the payment first.");
            }
            if (current.Paid >= current.Total)
            {
                throw new InvalidOperationException("This bill is already fully paid.");
            }

            conn.Execute("UPDATE tbl_billing SET billstatus = @Status WHERE billingid = @BillingId;",
                new { Status = isPaid ? "Partial" : "Unpaid", BillingId = billingId }, tx);
            tx.Commit();
        }

        public int DeleteBillingSP(int id)
        {
            const string sql = "DELETE FROM tbl_billing WHERE billingid = @BillingId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { BillingId = id });
        }

        public int GetMonthlyWaterConsumption(DateTime startDate, DateTime endDate)
        {
            return _reportRepository.GetMonthlyWaterConsumption(startDate, endDate);
        }

        public int GetLatestMonthWaterConsumption()
        {
            const string latestPeriodSql = @"
                SELECT COALESCE(SUM(b.currentreading - b.prevreading + b.meterchange), 0)::int
                FROM tbl_billing b
                INNER JOIN tbl_concessioner c ON c.concessionerid = b.concessionerid
                INNER JOIN tbl_user u ON u.userid = c.userid
                WHERE b.periodid = (
                    SELECT b2.periodid
                    FROM tbl_billing b2
                    INNER JOIN tbl_period p ON b2.periodid = p.periodid
                    INNER JOIN tbl_concessioner c2 ON b2.concessionerid = c2.concessionerid
                    WHERE c2.isdeleted = FALSE
                    ORDER BY p.periodend DESC, b2.createdat DESC
                    LIMIT 1
                )
                AND c.accounttype <> 'Mother Meter'
                AND c.isdeleted = FALSE
                AND u.isdeleted = FALSE;";

            using var conn = CreateConnection();
            var latestPeriodConsumption = conn.QuerySingleOrDefault<int?>(latestPeriodSql);

            if (latestPeriodConsumption.HasValue)
            {
                return latestPeriodConsumption.Value;
            }

            var latestBillingDate = conn.QueryFirstOrDefault<DateTime?>(
                "SELECT MAX(createdat) FROM tbl_billing;");

            if (!latestBillingDate.HasValue)
            {
                return 0;
            }

            var latest = latestBillingDate.Value;
            var startDate = new DateTime(latest.Year, latest.Month, 1, 0, 0, 0, DateTimeKind.Unspecified);
            var endDate = startDate.AddMonths(1);

            return GetMonthlyWaterConsumption(startDate, endDate);
        }

        public dynamic GetUnpaidBillsSummary()
        {
            return _reportRepository.GetUnpaidBillsSummary();
        }

        public dynamic GetOverdueBillsSummary()
        {
            return _reportRepository.GetOverdueBillsSummary();
        }

        public dynamic GetTotalBillingByPeriod(int periodId)
        {
            return _reportRepository.GetTotalBillingByPeriod(periodId);
        }

        public IEnumerable<dynamic> GetBillingWithPaymentSummary()
        {
            return _reportRepository.GetBillingWithPaymentSummary();
        }

        public bool UpdateBilling(BillingModel billing)
        {
            return UpdateBillingSP(billing) == 1;
        }
    }
}
