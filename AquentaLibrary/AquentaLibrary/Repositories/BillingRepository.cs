using System;
using System.Collections.Generic;
using AquentaLibrary.Models;
using Dapper;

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
            return Delete(id);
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
                    (b.currentreading - b.prevreading) AS consumption,
                    b.billamount,
                    COALESCE(b.penalty, 0.00) AS penalty,
                    b.billstatus,
                    b.createdat,
                    p.periodstart,
                    p.periodend
                FROM tbl_billing b
                INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
                LEFT JOIN tbl_period p ON b.periodid = p.periodid
                WHERE c.isdeleted = FALSE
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
                    (b.currentreading - b.prevreading) AS consumption,
                    b.billamount,
                    COALESCE(b.penalty, 0.00) AS penalty,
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
                    (b.currentreading - b.prevreading) AS consumption,
                    b.billamount,
                    COALESCE(b.penalty, 0.00) AS penalty,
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
                    (b.currentreading - b.prevreading) AS consumption,
                    b.billamount,
                    COALESCE(b.penalty, 0.00) AS penalty,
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
                    billamount, penalty, billstatus, createdat
                )
                VALUES (
                    @ConcessionerID, @UserId, @PeriodId, @PrevReading, @CurrentReading,
                    @BillAmount, @Penalty, @BillStatus, @CreatedAt
                )
                RETURNING billingid;";

            var createdAt = billing.CreatedAt == default ? DateTime.Now : billing.CreatedAt;
            var status = string.IsNullOrWhiteSpace(billing.BillStatus) ? "Unpaid" : billing.BillStatus;

            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql, new
            {
                billing.ConcessionerID,
                billing.UserId,
                billing.PeriodId,
                billing.PrevReading,
                billing.CurrentReading,
                billing.BillAmount,
                billing.Penalty,
                BillStatus = status,
                CreatedAt = createdAt
            });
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
                    billamount = @BillAmount,
                    penalty = @Penalty,
                    billstatus = @BillStatus,
                    createdat = CASE WHEN @CreatedAt > TIMESTAMP '1900-01-01' THEN @CreatedAt ELSE createdat END
                WHERE billingid = @BillingId;";

            using var conn = CreateConnection();
            return conn.Execute(sql, new
            {
                billing.BillingId,
                billing.ConcessionerID,
                billing.UserId,
                billing.PeriodId,
                billing.PrevReading,
                billing.CurrentReading,
                billing.BillAmount,
                billing.Penalty,
                BillStatus = string.IsNullOrWhiteSpace(billing.BillStatus) ? "Unpaid" : billing.BillStatus,
                billing.CreatedAt
            });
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
                SELECT COALESCE(SUM(b.currentreading - b.prevreading), 0)::int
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
                AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
                AND c.accountnumber NOT ILIKE '%MOTHER%'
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
