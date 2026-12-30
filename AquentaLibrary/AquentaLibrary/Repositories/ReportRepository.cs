using System;
using System.Collections.Generic;
using Dapper;
using Npgsql;

namespace AquentaLibrary.Repositories
{
    public class ReportRepository
    {
        private string ConnectionString => SqlConnectionResolver.GetWorkingConnectionString();

        private NpgsqlConnection CreateConnection()
        {
            return new NpgsqlConnection(ConnectionString);
        }

        public ReportRepository()
        {
        }

        public int GetTotalActiveConcessioners(string status = "Active")
        {
            const string sql = @"
                SELECT COUNT(c.concessionerid)::int
                FROM tbl_concessioner c
                INNER JOIN tbl_user u ON c.userid = u.userid
                WHERE c.status = @Status
                  AND c.isdeleted = FALSE
                  AND u.isdeleted = FALSE
                  AND c.accountnumber NOT ILIKE '%MOTHER%'
                  AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER';";

            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql, new { Status = status });
        }

        public int GetMonthlyWaterConsumption(DateTime startDate, DateTime endDate)
        {
            const string sql = @"
                SELECT COALESCE(SUM(b.currentreading - b.prevreading), 0)::int
                FROM tbl_billing b
                INNER JOIN tbl_concessioner c ON c.concessionerid = b.concessionerid
                INNER JOIN tbl_user u ON u.userid = c.userid
                INNER JOIN tbl_period per ON per.periodid = b.periodid
                WHERE per.periodstart >= @StartDate
                  AND per.periodstart < @EndDate
                  AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
                  AND c.accountnumber NOT ILIKE '%MOTHER%'
                  AND c.isdeleted = FALSE
                  AND u.isdeleted = FALSE;";

            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql, new { StartDate = startDate, EndDate = endDate });
        }

        public decimal GetPendingCollections()
        {
            const string sql = @"
                SELECT COALESCE(SUM(GREATEST(b.billamount + COALESCE(b.penalty, 0.00) - COALESCE((SELECT SUM(pm.amountpaid) FROM tbl_payment pm WHERE pm.billingid = b.billingid), 0.00), 0.00)), 0.00)
                FROM tbl_billing b
                INNER JOIN tbl_concessioner c ON c.concessionerid = b.concessionerid
                INNER JOIN tbl_user u ON u.userid = c.userid
                WHERE b.billstatus <> 'Paid'
                  AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
                  AND c.accountnumber NOT ILIKE '%MOTHER%'
                  AND c.isdeleted = FALSE
                  AND u.isdeleted = FALSE;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<decimal?>(sql) ?? 0m;
        }

        public decimal GetLatestMonthPendingCollections()
        {
            const string sql = @"
                SELECT COALESCE(SUM(b.billamount + COALESCE(b.penalty, 0.00) - COALESCE(p.totalamountpaid, 0.00)), 0.00)
                FROM tbl_billing b
                INNER JOIN tbl_concessioner c ON c.concessionerid = b.concessionerid
                INNER JOIN tbl_user u ON u.userid = c.userid
                LEFT JOIN (
                    SELECT billingid, SUM(amountpaid) AS totalamountpaid
                    FROM tbl_payment
                    GROUP BY billingid
                ) p ON b.billingid = p.billingid
                WHERE b.periodid = (
                    SELECT b2.periodid
                    FROM tbl_billing b2
                    INNER JOIN tbl_period pe ON b2.periodid = pe.periodid
                    INNER JOIN tbl_concessioner c2 ON b2.concessionerid = c2.concessionerid
                    WHERE c2.isdeleted = FALSE
                    ORDER BY pe.periodend DESC, b2.createdat DESC
                    LIMIT 1
                )
                AND UPPER(BTRIM(COALESCE(u.firstname, ''))) NOT LIKE '%MOTHER METER%'
                AND UPPER(BTRIM(COALESCE(c.accountnumber, ''))) NOT LIKE 'ACC-MOTHER%'
                AND c.isdeleted = FALSE
                AND u.isdeleted = FALSE;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<decimal?>(sql) ?? 0m;
        }

        public decimal GetTotalMonthlyAccountReceivable()
        {
            const string sql = @"
                SELECT COALESCE(SUM(b.billamount + COALESCE(b.penalty, 0.00)), 0.00)
                FROM tbl_billing b
                INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
                WHERE b.periodid = (
                    SELECT b2.periodid
                    FROM tbl_billing b2
                    INNER JOIN tbl_period p2 ON b2.periodid = p2.periodid
                    ORDER BY p2.periodend DESC
                    LIMIT 1
                )
                AND c.isdeleted = FALSE;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<decimal?>(sql) ?? 0m;
        }

        public decimal GetTotalMonthlyCollection()
        {
            const string sql = @"
                SELECT COALESCE(SUM(p.amountpaid), 0.00)
                FROM tbl_payment p
                INNER JOIN tbl_billing b ON p.billingid = b.billingid
                INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
                WHERE b.periodid = (
                    SELECT b2.periodid
                    FROM tbl_billing b2
                    INNER JOIN tbl_period p2 ON b2.periodid = p2.periodid
                    ORDER BY p2.periodend DESC
                    LIMIT 1
                )
                AND c.isdeleted = FALSE;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<decimal?>(sql) ?? 0m;
        }

        public decimal GetTotalAnnualAccountReceivable()
        {
            const string sql = @"
                SELECT COALESCE(SUM(b.billamount + COALESCE(b.penalty, 0.00)), 0.00)
                FROM tbl_billing b
                INNER JOIN tbl_period p ON b.periodid = p.periodid
                INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
                WHERE EXTRACT(YEAR FROM p.periodend) = (
                    SELECT EXTRACT(YEAR FROM p2.periodend)
                    FROM tbl_billing b2
                    INNER JOIN tbl_period p2 ON b2.periodid = p2.periodid
                    ORDER BY p2.periodend DESC
                    LIMIT 1
                )
                AND c.isdeleted = FALSE;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<decimal?>(sql) ?? 0m;
        }

        public int GetTotalConcessioners()
        {
            const string sql = "SELECT COUNT(concessionerid)::int FROM tbl_concessioner WHERE isdeleted = FALSE;";
            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql);
        }

        public dynamic GetTotalBillingByPeriod(int periodId)
        {
            const string sql = @"
                SELECT
                    COALESCE(SUM(billamount), 0.00) AS ""TotalBillingAmount"",
                    COUNT(billingid)::int AS ""TotalBills"",
                    COALESCE(SUM(penalty), 0.00) AS ""TotalPenalty""
                FROM tbl_billing
                WHERE periodid = @PeriodId;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<dynamic>(sql, new { PeriodId = periodId });
        }

        public dynamic GetTotalPaymentCollections(DateTime startDate, DateTime endDate)
        {
            const string sql = @"
                SELECT
                    COALESCE(SUM(amountpaid), 0.00) AS ""TotalPaymentCollected"",
                    COUNT(paymentid)::int AS ""TotalPayments""
                FROM tbl_payment
                WHERE datepaid >= @StartDate
                  AND datepaid < @EndDate;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<dynamic>(sql, new { StartDate = startDate, EndDate = endDate });
        }

        public dynamic GetUnpaidBillsSummary()
        {
            const string sql = @"
                SELECT
                    COUNT(b.billingid)::int AS ""UnpaidBillsCount"",
                    COALESCE(SUM(GREATEST(b.billamount + COALESCE(b.penalty, 0.00) - COALESCE((SELECT SUM(pm.amountpaid) FROM tbl_payment pm WHERE pm.billingid = b.billingid), 0.00), 0.00)), 0.00) AS ""TotalUnpaidAmount""
                FROM tbl_billing b
                INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
                WHERE b.billstatus IN ('Unpaid', 'Overdue', 'Partial')
                  AND c.isdeleted = FALSE;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<dynamic>(sql);
        }

        public dynamic GetOverdueBillsSummary()
        {
            const string sql = @"
                SELECT
                    COUNT(b.billingid)::int AS ""OverdueBillsCount"",
                    COALESCE(SUM(GREATEST(b.billamount + COALESCE(b.penalty, 0.00) - COALESCE((SELECT SUM(pm.amountpaid) FROM tbl_payment pm WHERE pm.billingid = b.billingid), 0.00), 0.00)), 0.00) AS ""TotalOverdueAmount""
                FROM tbl_billing b
                INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
                INNER JOIN tbl_period per ON per.periodid = b.periodid
                WHERE b.billstatus <> 'Paid'
                  -- Due on the 20th of the month after the billing month
                  AND CURRENT_DATE >= DATE_TRUNC('month', per.periodend) + INTERVAL '1 month 19 days'
                  AND c.isdeleted = FALSE;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<dynamic>(sql);
        }

        public IEnumerable<dynamic> GetBillingProgressByZone(int periodId)
        {
            const string sql = @"
                SELECT
                    d.districtid AS ""DistrictId"",
                    d.districtname AS ""DistrictName"",
                    COUNT(c.concessionerid)::int AS ""TotalReadings"",
                    SUM(CASE WHEN b.billingid IS NOT NULL AND b.currentreading > 0 THEN 1 ELSE 0 END)::int AS ""CompletedReadings""
                FROM tbl_district d
                LEFT JOIN tbl_concessioner c
                    ON c.districtid = d.districtid
                    AND c.status = 'Active'
                    AND c.isdeleted = FALSE
                    AND c.accountnumber NOT ILIKE '%MOTHER%'
                LEFT JOIN tbl_billing b
                    ON b.concessionerid = c.concessionerid
                    AND b.periodid = @PeriodId
                GROUP BY d.districtid, d.districtname
                ORDER BY d.districtid;";

            using var conn = CreateConnection();
            return conn.Query<dynamic>(sql, new { PeriodId = periodId });
        }

        public IEnumerable<dynamic> GetArrearSummaryReport()
        {
            const string sql = @"
                SELECT
                    concessionerid AS ""ConcessionerID"",
                    accountnumber AS ""AccountNumber"",
                    firstname AS ""FirstName"",
                    lastname AS ""LastName"",
                    districtname AS ""DistrictName"",
                    totalarrears AS ""TotalArrears"",
                    totalpenalty AS ""TotalPenalty"",
                    monthswithbalance AS ""MonthsWithBalance"",
                    earliestarrearperiod AS ""EarliestArrearPeriod"",
                    latestarrearperiod AS ""LatestArrearPeriod""
                FROM vw_arrearoverview
                ORDER BY totalarrears DESC, lastname, firstname;";

            using var conn = CreateConnection();
            return conn.Query<dynamic>(sql);
        }

        public dynamic GetTotalOverdueAmount()
        {
            const string sql = @"
                SELECT
                    totaloverdueamount AS ""TotalOverdueAmount"",
                    overdueconcessionercount AS ""OverdueConcessionerCount""
                FROM vw_dashboardstats;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<dynamic>(sql);
        }

        public IEnumerable<dynamic> GetDistrictConsumptionSummary()
        {
            const string sql = @"
                SELECT
                    d.districtid AS ""DistrictID"",
                    d.districtname AS ""DistrictName"",
                    COUNT(DISTINCT d.concessionerid)::int AS ""TotalCustomers"",
                    SUM(d.consumption)::int AS ""TotalConsumption"",
                    ROUND(AVG(d.consumption::numeric), 2) AS ""AvgConsumption""
                FROM vw_advancedreport_billingconsumptiondetail d
                CROSS JOIN vw_advancedreport_latestbillingmonth lm
                WHERE d.periodstart >= lm.monthstart
                  AND d.periodstart < lm.monthend
                  AND d.accountnumber NOT ILIKE '%MOTHER%'
                  AND UPPER(BTRIM(COALESCE(d.firstname, ''))) <> 'MOTHER METER'
                GROUP BY d.districtid, d.districtname
                HAVING SUM(d.consumption) > 0
                ORDER BY SUM(d.consumption) DESC;";

            using var conn = CreateConnection();
            return conn.Query<dynamic>(sql);
        }

        public IEnumerable<dynamic> GetBillingWithPaymentSummary()
        {
            const string sql = @"
                SELECT
                    r.accountnumber AS ""AccountNumber"",
                    r.address AS ""Address"",
                    r.categoryname AS ""CategoryName"",
                    r.firstname AS ""FirstName"",
                    r.lastname AS ""LastName"",
                    r.billingid AS ""BillingID"",
                    r.billamount AS ""BillAmount"",
                    r.penalty AS ""Penalty"",
                    r.billstatus AS ""BillStatus"",
                    r.createdat AS ""CreatedAt"",
                    r.totalpaid AS ""TotalPaid"",
                    r.consumption AS ""Consumption"",
                    r.paymentcount AS ""PaymentCount"",
                    r.totalbillsbyconcessioner AS ""TotalBills"",
                    r.membershipname AS ""MembershipName"",
                    r.periodstart AS ""PeriodStart"",
                    r.periodend AS ""PeriodEnd"",
                    r.meternumber AS ""MeterNumber""
                FROM vw_advancedreport_billingreportbase r
                ORDER BY r.billingid DESC;";

            using var conn = CreateConnection();
            return conn.Query<dynamic>(sql);
        }

        public IEnumerable<dynamic> GetActiveCustomerDebtAndUsageSummary()
        {
            const string sql = @"
                SELECT
                    accountnumber AS ""AccountNumber"",
                    fullname AS ""FullName"",
                    firstname AS ""FirstName"",
                    lastname AS ""LastName"",
                    districtname AS ""District"",
                    membershipname AS ""Membership"",
                    unpaidbillcount AS ""UnpaidBillCount"",
                    totaldebt AS ""TotalOwed"",
                    totalwaterused AS ""TotalWaterUsed"",
                    bucketcurrent AS ""BucketCurrent"",
                    bucket1_30 AS ""Bucket1_30"",
                    bucket31_60 AS ""Bucket31_60"",
                    bucket61_90 AS ""Bucket61_90"",
                    bucketover90 AS ""BucketOver90""
                FROM vw_highriskcollection
                ORDER BY totalwaterused DESC, totaldebt DESC;";

            using var conn = CreateConnection();
            return conn.Query<dynamic>(sql);
        }

        public IEnumerable<dynamic> GetDelinquentCustomersReport()
        {
            const string sql = @"
                SELECT
                    BTRIM(CONCAT(COALESCE(d.firstname, ''), ' ', COALESCE(d.lastname, ''))) AS ""FullName"",
                    d.accountnumber AS ""AccountNumber"",
                    d.address AS ""Address"",
                    d.contactnumber AS ""ContactNumber"",
                    d.concessionerstatus AS ""Status"",
                    d.districtname AS ""DistrictName"",
                    COUNT(DISTINCT d.billingid)::int AS ""UnpaidBillCount"",
                    COALESCE(SUM(d.outstandingamount), 0.00) AS ""TotalDebt"",
                    MIN(d.createdat) AS ""EarliestBillDate"",
                    MAX(d.createdat) AS ""LatestBillDate"",
                    MAX(d.currentreading)::int AS ""LastReading""
                FROM vw_advancedreport_delinquentcustomerdetail d
                GROUP BY
                    d.firstname,
                    d.lastname,
                    d.accountnumber,
                    d.address,
                    d.contactnumber,
                    d.concessionerstatus,
                    d.districtname
                ORDER BY COALESCE(SUM(d.outstandingamount), 0.00) DESC;";

            using var conn = CreateConnection();
            return conn.Query<dynamic>(sql);
        }

        public IEnumerable<dynamic> GetCollectionPerformanceSummary(DateTime startDate, DateTime endDate)
        {
            const string sql = @"
                SELECT
                    p.userid AS ""UserID"",
                    p.collectorname AS ""CollectorName"",
                    COUNT(DISTINCT p.paymentid)::int AS ""PaymentCount"",
                    COALESCE(SUM(p.amountpaid), 0.00) AS ""TotalAmountCollected"",
                    COUNT(DISTINCT CASE WHEN p.billstatus = 'Paid' THEN p.billingid END)::int AS ""BillsProcessed""
                FROM vw_advancedreport_paymentcollectiondetail p
                WHERE p.datepaid >= @StartDate
                  AND p.datepaid < @EndDate
                GROUP BY p.userid, p.collectorname
                ORDER BY COALESCE(SUM(p.amountpaid), 0.00) DESC;";

            using var conn = CreateConnection();
            return conn.Query<dynamic>(sql, new { StartDate = startDate, EndDate = endDate });
        }

        public IEnumerable<dynamic> GetMonthlyRevenueReport(int year)
        {
            const string sql = @"
                SELECT
                    MAKE_DATE(@Year, EXTRACT(MONTH FROM r.periodstart)::int, 1) AS ""Month"",
                    COUNT(DISTINCT r.billingid)::int AS ""TotalBillings"",
                    COALESCE(SUM(r.billamount), 0.00) AS ""TotalBillAmount"",
                    COALESCE(SUM(r.penalty), 0.00) AS ""TotalPenalty"",
                    COALESCE(SUM(r.totalpaid), 0.00) AS ""TotalPaymentCollected"",
                    COALESCE(SUM(r.billamount + r.penalty), 0.00) - COALESCE(SUM(r.totalpaid), 0.00) AS ""OutstandingAmount""
                FROM vw_advancedreport_billingreportbase r
                WHERE EXTRACT(YEAR FROM r.periodstart) = @Year
                GROUP BY EXTRACT(MONTH FROM r.periodstart)
                ORDER BY EXTRACT(MONTH FROM r.periodstart);";

            using var conn = CreateConnection();
            return conn.Query<dynamic>(sql, new { Year = year });
        }

        public IEnumerable<dynamic> GetMonthlyConsumptionReport(int year)
        {
            const string sql = @"
                SELECT
                    EXTRACT(MONTH FROM d.periodstart)::int AS ""MonthIndex"",
                    COALESCE(SUM(d.consumption), 0)::int AS ""TotalConsumption""
                FROM vw_advancedreport_billingconsumptiondetail d
                WHERE EXTRACT(YEAR FROM d.periodstart) = @Year
                GROUP BY EXTRACT(MONTH FROM d.periodstart)
                ORDER BY EXTRACT(MONTH FROM d.periodstart);";

            using var conn = CreateConnection();
            return conn.Query<dynamic>(sql, new { Year = year });
        }

        public IEnumerable<dynamic> GetMonthlyWaterLossReport(int year)
        {
            const string sql = @"
                WITH months AS (
                    SELECT generate_series(1, 12) AS monthindex
                ),
                consumption_by_month AS (
                    SELECT
                        EXTRACT(MONTH FROM COALESCE(p.periodend, p.periodstart))::int AS monthindex,
                        COALESCE(SUM(CASE
                            WHEN UPPER(BTRIM(COALESCE(u.firstname, ''))) = UPPER(@MotherFirstName)
                              OR UPPER(BTRIM(c.accountnumber)) = UPPER(@MotherAccountNumber)
                              OR UPPER(BTRIM(c.meternumber)) = UPPER(@MotherMeterNumber)
                            THEN (b.currentreading - b.prevreading)
                            ELSE 0
                        END), 0)::int AS mothermeterconsumption,
                        COALESCE(SUM(CASE
                            WHEN UPPER(BTRIM(COALESCE(u.firstname, ''))) = UPPER(@MotherFirstName)
                              OR UPPER(BTRIM(c.accountnumber)) = UPPER(@MotherAccountNumber)
                              OR UPPER(BTRIM(c.meternumber)) = UPPER(@MotherMeterNumber)
                            THEN 0
                            ELSE (b.currentreading - b.prevreading)
                        END), 0)::int AS concessionerconsumption
                    FROM tbl_billing b
                    INNER JOIN tbl_concessioner c ON c.concessionerid = b.concessionerid
                    INNER JOIN tbl_user u ON u.userid = c.userid
                    INNER JOIN tbl_period p ON p.periodid = b.periodid
                    WHERE EXTRACT(YEAR FROM COALESCE(p.periodend, p.periodstart)) = @Year
                      AND c.isdeleted = FALSE
                      AND u.isdeleted = FALSE
                    GROUP BY EXTRACT(MONTH FROM COALESCE(p.periodend, p.periodstart))
                )
                SELECT
                    m.monthindex AS ""MonthIndex"",
                    COALESCE(cb.mothermeterconsumption, 0)::int AS ""MotherMeterConsumption"",
                    COALESCE(cb.concessionerconsumption, 0)::int AS ""ConcessionerConsumption"",
                    (COALESCE(cb.mothermeterconsumption, 0) - COALESCE(cb.concessionerconsumption, 0))::int AS ""WaterLoss""
                FROM months m
                LEFT JOIN consumption_by_month cb ON cb.monthindex = m.monthindex
                ORDER BY m.monthindex;";

            using var conn = CreateConnection();
            return conn.Query<dynamic>(sql, new
            {
                Year = year,
                MotherFirstName = "MOTHER METER",
                MotherAccountNumber = "ACC-MOTHER-0001",
                MotherMeterNumber = "MTR-MOTHER-0001"
            });
        }

        public dynamic GetLatestMonthWaterDistributionSummary()
        {
            var latestSelector = GetLatestPeriodSelector();
            if (latestSelector == null)
            {
                return new
                {
                    LatestPeriodStart = (DateTime?)null,
                    LatestPeriodEnd = (DateTime?)null,
                    LatestYear = 0,
                    LatestMonthIndex = 0,
                    TotalConsumption = 0,
                    MotherMeterConsumption = 0,
                    ConcessionerConsumption = 0,
                    UnaccountedWater = 0,
                    ConcessionerPercentage = 0m,
                    UnaccountedPercentage = 0m
                };
            }

            var latestYear = Convert.ToInt32(latestSelector.LatestYear ?? 0);
            var latestMonthIndex = Convert.ToInt32(latestSelector.LatestMonthIndex ?? 0);

            var monthlyRows = GetMonthlyWaterLossReport(latestYear);
            dynamic? latestRow = null;
            foreach (var row in monthlyRows)
            {
                if (Convert.ToInt32(row.MonthIndex ?? 0) == latestMonthIndex)
                {
                    latestRow = row;
                    break;
                }
            }

            var motherMeterConsumption = Convert.ToInt32(latestRow?.MotherMeterConsumption ?? 0);
            var concessionerConsumption = Convert.ToInt32(latestRow?.ConcessionerConsumption ?? 0);
            var unaccountedWater = Convert.ToInt32(latestRow?.WaterLoss ?? (motherMeterConsumption - concessionerConsumption));
            var totalConsumption = motherMeterConsumption + concessionerConsumption;

            decimal concessionerPercent = 0;
            decimal unaccountedPercent = 0;
            if (motherMeterConsumption > 0)
            {
                concessionerPercent = Math.Round((decimal)concessionerConsumption * 100m / motherMeterConsumption, 1);
                unaccountedPercent = Math.Round((decimal)unaccountedWater * 100m / motherMeterConsumption, 1);
            }

            return new
            {
                LatestPeriodStart = (DateTime?)latestSelector.LatestPeriodStart,
                LatestPeriodEnd = (DateTime?)latestSelector.LatestPeriodEnd,
                LatestYear = latestYear,
                LatestMonthIndex = latestMonthIndex,
                TotalConsumption = totalConsumption,
                MotherMeterConsumption = motherMeterConsumption,
                ConcessionerConsumption = concessionerConsumption,
                UnaccountedWater = unaccountedWater,
                ConcessionerPercentage = concessionerPercent,
                UnaccountedPercentage = unaccountedPercent
            };
        }

        public dynamic GetLatestPeriodSelector()
        {
            const string sql = @"
                SELECT
                    p.periodid AS ""LatestPeriodID"",
                    p.periodstart AS ""LatestPeriodStart"",
                    COALESCE(p.periodend, p.periodstart) AS ""LatestPeriodEnd"",
                    EXTRACT(YEAR FROM COALESCE(p.periodend, p.periodstart))::int AS ""LatestYear"",
                    EXTRACT(MONTH FROM COALESCE(p.periodend, p.periodstart))::int AS ""LatestMonthIndex""
                FROM tbl_billing b
                INNER JOIN tbl_period p ON b.periodid = p.periodid
                INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
                WHERE c.isdeleted = FALSE
                ORDER BY COALESCE(p.periodend, p.periodstart) DESC, b.createdat DESC
                LIMIT 1;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<dynamic>(sql);
        }

        public dynamic GetCustomerAccountDetailReport(int concessionerId)
        {
            const string sql = @"
                SELECT
                    c.concessionerid AS ""ConcessionerID"",
                    c.accountnumber AS ""AccountNumber"",
                    c.meternumber AS ""MeterNumber"",
                    BTRIM(CONCAT(COALESCE(u.firstname, ''), ' ', COALESCE(u.lastname, ''))) AS ""CustomerName"",
                    u.username AS ""Username"",
                    c.address AS ""Address"",
                    c.contactnumber AS ""ContactNumber"",
                    c.emailaddress AS ""EmailAddress"",
                    d.districtname AS ""DistrictName"",
                    cat.categoryname AS ""CategoryName"",
                    m.membershipname AS ""MembershipName"",
                    m.discountrate AS ""DiscountRate"",
                    c.status AS ""Status"",
                    COALESCE(a.totalbillsgenerated, 0)::int AS ""TotalBillsGenerated"",
                    COALESCE(a.paidbills, 0)::int AS ""PaidBills"",
                    COALESCE(a.unpaidbills, 0)::int AS ""UnpaidBills"",
                    COALESCE(a.totaloutstanding, 0.00) AS ""TotalOutstanding"",
                    COALESCE(a.totalwaterconsumed, 0)::int AS ""TotalWaterConsumed""
                FROM tbl_concessioner c
                INNER JOIN tbl_user u ON c.userid = u.userid
                INNER JOIN tbl_district d ON c.districtid = d.districtid
                INNER JOIN tbl_category cat ON c.categoryid = cat.categoryid
                INNER JOIN tbl_membership m ON c.membershipid = m.membershipid
                LEFT JOIN vw_advancedreport_concessionerbillingsummary a ON c.concessionerid = a.concessionerid
                WHERE c.concessionerid = @ConcessionerId
                  AND c.isdeleted = FALSE;";

            using var conn = CreateConnection();
            return conn.QuerySingleOrDefault<dynamic>(sql, new { ConcessionerId = concessionerId });
        }

        public dynamic GetDashboardSummary()
        {
            try
            {
                const string sql = @"
                    SELECT
                        totalactivemembers AS ""TotalActiveMembers"",
                        totalpendingcollections AS ""TotalPendingCollections"",
                        currentmonthconsumption AS ""CurrentMonthConsumption"",
                        totalregistered AS ""TotalRegistered"",
                        totaloverdueamount AS ""TotalOverdueAmount"",
                        overdueconcessionercount AS ""OverdueConcessionerCount""
                    FROM vw_dashboardstats;";

                using var conn = CreateConnection();
                var dashboard = conn.QuerySingleOrDefault<dynamic>(sql);

                return new
                {
                    TotalActiveConcessioners = dashboard?.TotalActiveMembers ?? 0,
                    TotalConcessioners = dashboard?.TotalRegistered ?? 0,
                    WaterConsumedThisMonth = dashboard?.CurrentMonthConsumption ?? 0,
                    UnpaidBillsCount = dashboard?.OverdueConcessionerCount ?? 0,
                    TotalUnpaidAmount = dashboard?.TotalOverdueAmount ?? 0m,
                    OverdueBillsCount = dashboard?.OverdueConcessionerCount ?? 0,
                    TotalOverdueAmount = dashboard?.TotalOverdueAmount ?? 0m
                };
            }
            catch (Exception ex)
            {
                throw new Exception($"Error retrieving dashboard summary: {ex.Message}", ex);
            }
        }
    }
}
