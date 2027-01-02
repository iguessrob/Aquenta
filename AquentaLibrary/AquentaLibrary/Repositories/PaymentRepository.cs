using System;
using System.Collections.Generic;
using System.Linq;
using AquentaLibrary.Models;
using Dapper;
using Npgsql;

namespace AquentaLibrary.Repositories
{
    public class PaymentRepository : GenericRepository<PaymentModel>
    {
        private readonly ReportRepository _reportRepository = new ReportRepository();

        private sealed class UnpaidBillingRow
        {
            public int BillingId { get; set; }
            public decimal BillTotal { get; set; }
            public decimal ExistingPaid { get; set; }
            public decimal Outstanding { get; set; }
        }

        public bool AddPayment(PaymentModel payment)
        {
            if (payment.DatePaid == default)
            {
                payment.DatePaid = PhilippineTime.Now;
            }
            return Add(payment);
        }

        public bool DeletePayment(int id)
        {
            return Delete(id);
        }

        public IEnumerable<PaymentModel> GetAllPayment()
        {
            const string sql = @"
                SELECT
                    COALESCE(p.paymentid, 0) AS PaymentId,
                    b.billingid AS BillingId,
                    COALESCE(p.amountpaid, 0.00) AS AmountPaid,
                    p.datepaid AS DatePaid,
                    b.billamount AS BillAmount,
                    COALESCE(b.penalty, 0.00) AS Penalty,
                    b.billstatus AS BillStatus,
                    b.concessionerid AS ConcessionerID,
                    per.periodstart AS PeriodStart,
                    per.periodend AS PeriodEnd,
                    COALESCE(arr.arrears, 0.00) AS Arrears
                FROM tbl_billing b
                LEFT JOIN tbl_payment p ON b.billingid = p.billingid
                INNER JOIN tbl_period per ON b.periodid = per.periodid
                CROSS JOIN LATERAL (
                    SELECT COALESCE(SUM(sub.outstanding), 0.00) AS arrears
                    FROM (
                        SELECT
                            b2.billamount + COALESCE(b2.penalty, 0.00)
                            - COALESCE((SELECT SUM(p2.amountpaid) FROM tbl_payment p2 WHERE p2.billingid = b2.billingid), 0.00) AS outstanding
                        FROM tbl_billing b2
                        INNER JOIN tbl_period per2 ON b2.periodid = per2.periodid
                        WHERE b2.concessionerid = b.concessionerid
                          AND per2.periodend < per.periodend
                          AND b2.billstatus IN ('Unpaid', 'Overdue', 'Partial')
                    ) sub
                    WHERE sub.outstanding > 0
                ) arr
                ORDER BY b.billingid DESC;";

            using var conn = CreateConnection();
            return conn.Query<PaymentModel>(sql);
        }

        public PaymentModel GetPaymentById(int id)
        {
            const string sql = @"
                SELECT paymentid, billingid, amountpaid, datepaid
                FROM tbl_payment
                WHERE paymentid = @PaymentId;";
            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<PaymentModel>(sql, new { PaymentId = id });
        }

        public IEnumerable<PaymentModel> GetPaymentByBillingId(int billingId)
        {
            const string sql = @"
                SELECT paymentid, billingid, amountpaid, datepaid
                FROM tbl_payment
                WHERE billingid = @BillingId
                ORDER BY datepaid DESC;";
            using var conn = CreateConnection();
            return conn.Query<PaymentModel>(sql, new { BillingId = billingId });
        }

        public int InsertPayment(PaymentModel payment)
        {
            const string sql = @"
                INSERT INTO tbl_payment (billingid, amountpaid, datepaid)
                VALUES (@BillingId, @AmountPaid, @DatePaid)
                RETURNING paymentid;";

            var datePaid = payment.DatePaid == default ? PhilippineTime.Now : payment.DatePaid;
            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql, new
            {
                payment.BillingId,
                payment.AmountPaid,
                DatePaid = datePaid
            });
        }

        public int UpdatePaymentSP(PaymentModel payment)
        {
            const string sql = @"
                UPDATE tbl_payment
                SET billingid = @BillingId,
                    amountpaid = @AmountPaid,
                    datepaid = CASE WHEN @DatePaid > TIMESTAMP '1900-01-01' THEN @DatePaid ELSE datepaid END
                WHERE paymentid = @PaymentId;";

            using var conn = CreateConnection();
            return conn.Execute(sql, payment);
        }

        public int DeletePaymentSP(int id)
        {
            const string sql = "DELETE FROM tbl_payment WHERE paymentid = @PaymentId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { PaymentId = id });
        }

        public dynamic GetTotalPaymentCollections(DateTime startDate, DateTime endDate)
        {
            return _reportRepository.GetTotalPaymentCollections(startDate, endDate);
        }

        public bool UpdatePayment(PaymentModel payment)
        {
            return UpdatePaymentSP(payment) == 1;
        }

        public IEnumerable<PaymentModel> GetPaymentsByConcessionerId(int concessionerId)
        {
            const string sql = @"
                SELECT
                    p.paymentid AS PaymentId,
                    p.billingid AS BillingId,
                    p.amountpaid AS AmountPaid,
                    p.datepaid AS DatePaid,
                    per.periodstart AS PeriodStart,
                    per.periodend AS PeriodEnd,
                    b.billamount AS BillAmount,
                    COALESCE(b.penalty, 0.00) AS Penalty
                FROM tbl_payment p
                INNER JOIN tbl_billing b ON p.billingid = b.billingid
                INNER JOIN tbl_period per ON b.periodid = per.periodid
                WHERE b.concessionerid = @ConcessionerId
                ORDER BY p.datepaid DESC;";

            using var conn = CreateConnection();
            return conn.Query<PaymentModel>(sql, new { ConcessionerId = concessionerId });
        }

        public IEnumerable<dynamic> DistributePayment(int concessionerId, decimal amountPaid, int currentBillingId)
        {
            if (amountPaid < 0.01m)
            {
                throw new InvalidOperationException("Amount paid must be at least ₱0.01.");
            }
            if (decimal.Round(amountPaid, 2) != amountPaid)
            {
                throw new InvalidOperationException("Amount paid can only have two decimal places.");
            }

            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();
            try
            {
                LockConcessioner(conn, tx, concessionerId);

                const string unpaidSql = @"
                    SELECT
                        b.billingid AS BillingId,
                        (b.billamount + COALESCE(b.penalty, 0.00)) AS BillTotal,
                        COALESCE(pt.totalpaid, 0.00) AS ExistingPaid,
                        (b.billamount + COALESCE(b.penalty, 0.00) - COALESCE(pt.totalpaid, 0.00)) AS Outstanding
                    FROM tbl_billing b
                    INNER JOIN tbl_period p ON b.periodid = p.periodid
                    LEFT JOIN (
                        SELECT billingid, SUM(amountpaid) AS totalpaid
                        FROM tbl_payment
                        GROUP BY billingid
                    ) pt ON pt.billingid = b.billingid
                    WHERE b.concessionerid = @ConcessionerId
                      AND b.billstatus IN ('Unpaid', 'Overdue', 'Partial')
                      AND (b.billamount + COALESCE(b.penalty, 0.00) - COALESCE(pt.totalpaid, 0.00)) > 0
                    ORDER BY p.periodend ASC, b.billingid ASC;";

                var unpaidRows = conn.Query<UnpaidBillingRow>(
                    unpaidSql,
                    new { ConcessionerId = concessionerId },
                    transaction: tx).ToList();

                decimal totalOutstanding = unpaidRows.Sum(r => r.Outstanding);
                if (amountPaid > totalOutstanding)
                {
                    throw new InvalidOperationException(
                        totalOutstanding > 0
                            ? $"This customer only owes ₱{totalOutstanding:N2}. Enter that amount or less."
                            : "This customer has no unpaid bill.");
                }

                decimal remaining = amountPaid;
                foreach (var row in unpaidRows)
                {
                    if (remaining <= 0) break;

                    decimal apply = Math.Min(remaining, row.Outstanding);
                    if (apply <= 0) continue;

                    // Always a new row, so earlier payments keep their own amount and date.
                    // NOW() is the same for the whole transaction: rows sharing it are one payment.
                    conn.Execute(
                        @"INSERT INTO tbl_payment (billingid, amountpaid, datepaid)
                          VALUES (@BillingId, @AmountPaid, NOW() AT TIME ZONE 'Asia/Manila');",
                        new
                        {
                            row.BillingId,
                            AmountPaid = apply
                        },
                        transaction: tx);

                    // A bill that is still short keeps its status, so one accepted as Paid stays accepted
                    if (row.ExistingPaid + apply >= row.BillTotal)
                    {
                        conn.Execute(
                            "UPDATE tbl_billing SET billstatus = 'Paid' WHERE billingid = @BillingId;",
                            new { row.BillingId },
                            transaction: tx);
                    }

                    remaining -= apply;
                }

                tx.Commit();

                return QueryConcessionerPaymentsDynamic(conn, concessionerId);
            }
            catch
            {
                tx.Rollback();
                throw;
            }
        }

        private static void LockConcessioner(NpgsqlConnection conn, NpgsqlTransaction tx, int concessionerId)
        {
            // Two payments for the same customer must run one after the other
            conn.Execute(
                "SELECT 1 FROM tbl_concessioner WHERE concessionerid = @ConcessionerId FOR UPDATE;",
                new { ConcessionerId = concessionerId },
                transaction: tx);
        }

        /// <summary>
        /// Undo only the latest payment of a concessioner (all rows it was split into).
        /// </summary>
        public IEnumerable<dynamic> ReverseDistribution(int concessionerId)
        {
            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();
            try
            {
                LockConcessioner(conn, tx, concessionerId);

                var billingIds = conn.Query<int>(
                    @"DELETE FROM tbl_payment
                      WHERE paymentid IN (
                          SELECT p.paymentid
                          FROM tbl_payment p
                          INNER JOIN tbl_billing b ON b.billingid = p.billingid
                          WHERE b.concessionerid = @ConcessionerId
                            AND p.amountpaid > 0
                            AND p.datepaid = (
                                SELECT MAX(p2.datepaid)
                                FROM tbl_payment p2
                                INNER JOIN tbl_billing b2 ON b2.billingid = p2.billingid
                                WHERE b2.concessionerid = @ConcessionerId
                                  AND p2.amountpaid > 0
                            )
                      )
                      RETURNING billingid;",
                    new { ConcessionerId = concessionerId },
                    transaction: tx).ToArray();

                if (billingIds.Length == 0)
                {
                    throw new InvalidOperationException("This concessioner has no payment to undo.");
                }

                conn.Execute(
                    @"UPDATE tbl_billing b
                      SET billstatus = CASE
                          WHEN b.billstatus = 'Partial'
                               AND EXISTS (SELECT 1 FROM tbl_payment p WHERE p.billingid = b.billingid AND p.amountpaid > 0) THEN 'Partial'
                          ELSE 'Unpaid'
                      END
                      WHERE b.billingid = ANY(@BillingIds)
                        AND b.billamount + COALESCE(b.penalty, 0.00)
                            > COALESCE((SELECT SUM(p.amountpaid) FROM tbl_payment p WHERE p.billingid = b.billingid), 0.00);",
                    new { BillingIds = billingIds },
                    transaction: tx);

                tx.Commit();

                return QueryConcessionerPaymentsDynamic(conn, concessionerId);
            }
            catch
            {
                tx.Rollback();
                throw;
            }
        }

        private static IEnumerable<dynamic> QueryConcessionerPaymentsDynamic(NpgsqlConnection conn, int concessionerId)
        {
            const string sql = @"
                SELECT
                    p.paymentid AS ""PaymentID"",
                    p.billingid AS ""BillingID"",
                    p.amountpaid AS ""AmountPaid"",
                    p.datepaid AS ""DatePaid"",
                    b.billamount AS ""BillAmount"",
                    COALESCE(b.penalty, 0.00) AS ""Penalty"",
                    b.billstatus AS ""BillStatus"",
                    per.periodstart AS ""PeriodStart"",
                    per.periodend AS ""PeriodEnd""
                FROM tbl_payment p
                INNER JOIN tbl_billing b ON p.billingid = b.billingid
                INNER JOIN tbl_period per ON b.periodid = per.periodid
                WHERE b.concessionerid = @ConcessionerId
                ORDER BY per.periodend ASC;";

            return conn.Query<dynamic>(sql, new { ConcessionerId = concessionerId });
        }
    }
}
