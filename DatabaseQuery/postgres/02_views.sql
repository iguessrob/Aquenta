-- ============================================================================
-- AQUENTA WATER MANAGEMENT SYSTEM - POSTGRESQL VIEWS (IDEMPOTENT)
-- Compatible with PostgreSQL 15/16, Supabase, and Neon
-- ============================================================================

BEGIN;

-- 1. Concessioner ordering view (Purok 1..7 numeric sort, fallback 9999)
CREATE OR REPLACE VIEW vw_concessionerordered AS
SELECT
    c.concessionerid,
    c.userid,
    c.categoryid,
    c.membershipid,
    c.districtid,
    c.accountnumber,
    c.accountorder,
    c.meternumber,
    c.address,
    c.contactnumber,
    c.emailaddress,
    c.status,
    c.isdeleted,
    d.districtname,
    CASE
        WHEN UPPER(BTRIM(COALESCE(d.districtname, ''))) ~ '^PUROK [0-9]+$'
            THEN CAST(SUBSTRING(UPPER(BTRIM(d.districtname)) FROM '^PUROK ([0-9]+)$') AS INT)
        ELSE 9999
    END AS sortdistrictorder
FROM tbl_concessioner c
LEFT JOIN tbl_district d ON c.districtid = d.districtid;

-- 2. Latest billing month boundary
CREATE OR REPLACE VIEW vw_advancedreport_latestbillingmonth AS
SELECT
    DATE_TRUNC('month', MAX(b.createdat))::timestamp AS monthstart,
    (DATE_TRUNC('month', MAX(b.createdat)) + INTERVAL '1 month')::timestamp AS monthend
FROM tbl_billing b;

-- 3. Detailed billing & consumption dataset (includes Mother Meter for water-loss / total-consumption reports)
CREATE OR REPLACE VIEW vw_advancedreport_billingconsumptiondetail AS
SELECT
    b.billingid,
    b.concessionerid,
    b.userid,
    b.periodid,
    b.createdat,
    b.billstatus,
    b.prevreading,
    b.currentreading,
    (b.currentreading - b.prevreading) AS consumption,
    b.billamount,
    COALESCE(b.penalty, 0.00) AS penalty,
    c.accountnumber,
    c.meternumber,
    c.address,
    c.contactnumber,
    c.emailaddress,
    c.status AS concessionerstatus,
    c.categoryid,
    c.membershipid,
    c.districtid,
    d.districtname,
    cat.categoryname,
    m.membershipname,
    m.discountrate,
    u.username,
    u.firstname,
    u.lastname,
    per.periodstart,
    per.periodend
FROM tbl_billing b
INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
INNER JOIN tbl_user u ON c.userid = u.userid
LEFT JOIN tbl_period per ON b.periodid = per.periodid
LEFT JOIN tbl_district d ON c.districtid = d.districtid
LEFT JOIN tbl_category cat ON c.categoryid = cat.categoryid
LEFT JOIN tbl_membership m ON c.membershipid = m.membershipid
WHERE c.isdeleted = FALSE
  AND u.isdeleted = FALSE;

-- 4. Aggregated payment totals per billing
CREATE OR REPLACE VIEW vw_advancedreport_billingpaymentsummary AS
SELECT
    b.billingid,
    COALESCE(SUM(p.amountpaid), 0.00) AS totalpaid,
    COUNT(p.paymentid)::int AS paymentcount
FROM tbl_billing b
LEFT JOIN tbl_payment p ON p.billingid = b.billingid
GROUP BY b.billingid;

-- 5. Comprehensive billing report base
CREATE OR REPLACE VIEW vw_advancedreport_billingreportbase AS
SELECT
    d.billingid,
    d.concessionerid,
    d.userid,
    d.periodid,
    d.createdat,
    d.billstatus,
    d.prevreading,
    d.currentreading,
    d.consumption,
    d.billamount,
    d.penalty,
    d.accountnumber,
    d.meternumber,
    d.address,
    d.contactnumber,
    d.emailaddress,
    d.concessionerstatus,
    d.categoryid,
    d.membershipid,
    d.districtid,
    d.districtname,
    d.categoryname,
    d.membershipname,
    d.discountrate,
    d.username,
    d.firstname,
    d.lastname,
    d.periodstart,
    d.periodend,
    COALESCE(p.totalpaid, 0.00) AS totalpaid,
    COALESCE(p.paymentcount, 0)::int AS paymentcount,
    SUM(d.billamount) OVER (PARTITION BY d.concessionerid) AS totalbillsbyconcessioner
FROM vw_advancedreport_billingconsumptiondetail d
LEFT JOIN vw_advancedreport_billingpaymentsummary p ON p.billingid = d.billingid;

-- 6. Per-concessioner billing & aging summary
CREATE OR REPLACE VIEW vw_advancedreport_concessionerbillingsummary AS
SELECT
    d.concessionerid,
    COUNT(DISTINCT d.billingid)::int AS totalbillsgenerated,
    COUNT(DISTINCT CASE WHEN d.billstatus = 'Paid' THEN d.billingid END)::int AS paidbills,
    COUNT(DISTINCT CASE WHEN d.billstatus IN ('Unpaid', 'Overdue', 'Partial') THEN d.billingid END)::int AS unpaidbills,
    COUNT(DISTINCT CASE WHEN d.billstatus IN ('Unpaid', 'Overdue', 'Partial') THEN d.billingid END)::int AS unpaidbillcount,
    COALESCE(SUM(CASE
        WHEN d.billstatus IN ('Unpaid', 'Overdue', 'Partial')
        THEN GREATEST(d.billamount + d.penalty - COALESCE(p.totalpaid, 0.00), 0.00)
        ELSE 0.00
    END), 0.00) AS totaloutstanding,
    COALESCE(SUM(d.consumption), 0)::int AS totalwaterconsumed,
    MIN(d.createdat) AS earliestbilldate,
    MAX(d.createdat) AS latestbilldate,
    COALESCE(SUM(CASE
        WHEN d.billstatus IN ('Unpaid', 'Overdue', 'Partial') AND (CURRENT_DATE - d.createdat::date) <= 0
        THEN GREATEST(d.billamount + d.penalty - COALESCE(p.totalpaid, 0.00), 0.00)
        ELSE 0.00
    END), 0.00) AS bucketcurrent,
    COALESCE(SUM(CASE
        WHEN d.billstatus IN ('Unpaid', 'Overdue', 'Partial') AND (CURRENT_DATE - d.createdat::date) BETWEEN 1 AND 30
        THEN GREATEST(d.billamount + d.penalty - COALESCE(p.totalpaid, 0.00), 0.00)
        ELSE 0.00
    END), 0.00) AS bucket1_30,
    COALESCE(SUM(CASE
        WHEN d.billstatus IN ('Unpaid', 'Overdue', 'Partial') AND (CURRENT_DATE - d.createdat::date) BETWEEN 31 AND 60
        THEN GREATEST(d.billamount + d.penalty - COALESCE(p.totalpaid, 0.00), 0.00)
        ELSE 0.00
    END), 0.00) AS bucket31_60,
    COALESCE(SUM(CASE
        WHEN d.billstatus IN ('Unpaid', 'Overdue', 'Partial') AND (CURRENT_DATE - d.createdat::date) BETWEEN 61 AND 90
        THEN GREATEST(d.billamount + d.penalty - COALESCE(p.totalpaid, 0.00), 0.00)
        ELSE 0.00
    END), 0.00) AS bucket61_90,
    COALESCE(SUM(CASE
        WHEN d.billstatus IN ('Unpaid', 'Overdue', 'Partial') AND (CURRENT_DATE - d.createdat::date) > 90
        THEN GREATEST(d.billamount + d.penalty - COALESCE(p.totalpaid, 0.00), 0.00)
        ELSE 0.00
    END), 0.00) AS bucketover90
FROM vw_advancedreport_billingconsumptiondetail d
LEFT JOIN vw_advancedreport_billingpaymentsummary p ON p.billingid = d.billingid
GROUP BY d.concessionerid;

-- 7. Delinquent customers detail (excludes Mother Meter)
CREATE OR REPLACE VIEW vw_advancedreport_delinquentcustomerdetail AS
SELECT
    d.billingid,
    d.concessionerid,
    d.firstname,
    d.lastname,
    d.accountnumber,
    d.address,
    d.contactnumber,
    d.districtname,
    d.concessionerstatus,
    d.billstatus,
    d.billamount,
    d.penalty,
    GREATEST(d.billamount + d.penalty - COALESCE(p.totalpaid, 0.00), 0.00) AS outstandingamount,
    d.createdat,
    d.currentreading,
    COALESCE(s.unpaidbillcount, 0) AS unpaidbillcount
FROM vw_advancedreport_billingconsumptiondetail d
LEFT JOIN vw_advancedreport_billingpaymentsummary p ON p.billingid = d.billingid
LEFT JOIN vw_advancedreport_concessionerbillingsummary s ON d.concessionerid = s.concessionerid
WHERE d.billstatus IN ('Unpaid', 'Overdue', 'Partial')
  AND d.accountnumber NOT ILIKE '%MOTHER%'
  AND UPPER(BTRIM(COALESCE(d.firstname, ''))) <> 'MOTHER METER'
  AND (
      d.concessionerstatus = 'Delinquent'
      OR d.billstatus = 'Overdue'
      OR COALESCE(s.unpaidbillcount, 0) >= 2
  );

-- 8. Payment collection detail (collector performance)
CREATE OR REPLACE VIEW vw_advancedreport_paymentcollectiondetail AS
SELECT
    p.paymentid,
    p.billingid,
    p.amountpaid,
    p.datepaid,
    b.userid,
    BTRIM(CONCAT(COALESCE(u.firstname, ''), ' ', COALESCE(u.lastname, ''))) AS collectorname,
    b.billstatus
FROM tbl_payment p
INNER JOIN tbl_billing b ON p.billingid = b.billingid
INNER JOIN tbl_user u ON b.userid = u.userid;

-- 9. Monthly revenue trend (excludes Mother Meter)
CREATE OR REPLACE VIEW vw_monthlyrevenuetrend AS
SELECT
    EXTRACT(YEAR FROM b.createdat)::int AS year,
    EXTRACT(MONTH FROM b.createdat)::int AS month,
    COALESCE(SUM(b.billamount + COALESCE(b.penalty, 0.00)), 0.00) AS totalbilled,
    COALESCE(SUM(ps.totalpaid), 0.00) AS totalcollected
FROM tbl_billing b
INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
INNER JOIN tbl_user u ON c.userid = u.userid
LEFT JOIN vw_advancedreport_billingpaymentsummary ps ON b.billingid = ps.billingid
WHERE c.accountnumber NOT ILIKE '%MOTHER%'
  AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
  AND c.isdeleted = FALSE
  AND u.isdeleted = FALSE
GROUP BY EXTRACT(YEAR FROM b.createdat), EXTRACT(MONTH FROM b.createdat);

-- 10. Customer account base (excludes Mother Meter)
CREATE OR REPLACE VIEW vw_customeraccountbase AS
SELECT
    c.concessionerid,
    c.accountnumber,
    BTRIM(CONCAT(COALESCE(u.firstname, ''), ' ', COALESCE(u.lastname, ''))) AS fullname,
    COALESCE(SUM(b.currentreading - b.prevreading), 0)::int AS lifetimeconsumption,
    COALESCE(SUM(b.billamount + COALESCE(b.penalty, 0.00)), 0.00) - COALESCE(SUM(ps.totalpaid), 0.00) AS remainingbalance
FROM tbl_concessioner c
INNER JOIN tbl_user u ON c.userid = u.userid
LEFT JOIN tbl_billing b ON c.concessionerid = b.concessionerid
LEFT JOIN vw_advancedreport_billingpaymentsummary ps ON b.billingid = ps.billingid
WHERE c.accountnumber NOT ILIKE '%MOTHER%'
  AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
  AND c.isdeleted = FALSE
  AND u.isdeleted = FALSE
GROUP BY c.concessionerid, c.accountnumber, u.firstname, u.lastname;

-- 11. District progress (excludes Mother Meter)
CREATE OR REPLACE VIEW vw_districtprogress AS
SELECT
    d.districtid,
    d.districtname,
    COUNT(DISTINCT CASE
        WHEN c.status = 'Active'
         AND c.isdeleted = FALSE
         AND u.isdeleted = FALSE
         AND c.accountnumber NOT ILIKE '%MOTHER%'
         AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
        THEN c.concessionerid
    END)::int AS activecount,
    COUNT(DISTINCT CASE
        WHEN c.isdeleted = FALSE
         AND u.isdeleted = FALSE
         AND c.accountnumber NOT ILIKE '%MOTHER%'
         AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
        THEN b.billingid
    END)::int AS readingscompleted
FROM tbl_district d
LEFT JOIN tbl_concessioner c ON d.districtid = c.districtid AND c.isdeleted = FALSE
LEFT JOIN tbl_user u ON c.userid = u.userid AND u.isdeleted = FALSE
LEFT JOIN tbl_billing b ON c.concessionerid = b.concessionerid
GROUP BY d.districtid, d.districtname;

-- 12. Dashboard statistics (single row, excludes Mother Meter)
CREATE OR REPLACE VIEW vw_dashboardstats AS
SELECT
    (SELECT COUNT(*)::int
     FROM tbl_concessioner c
     INNER JOIN tbl_user u ON c.userid = u.userid
     WHERE c.status = 'Active'
       AND c.accountnumber NOT ILIKE '%MOTHER%'
       AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
       AND c.isdeleted = FALSE
       AND u.isdeleted = FALSE) AS totalactivemembers,
    (SELECT COALESCE(SUM(b.billamount), 0.00)
     FROM tbl_billing b
     INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
     INNER JOIN tbl_user u ON c.userid = u.userid
     WHERE b.billstatus <> 'Paid'
       AND c.accountnumber NOT ILIKE '%MOTHER%'
       AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
       AND c.isdeleted = FALSE
       AND u.isdeleted = FALSE) AS totalpendingcollections,
    (SELECT COALESCE(SUM(b.currentreading - b.prevreading), 0)::int
     FROM tbl_billing b
     INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
     INNER JOIN tbl_user u ON c.userid = u.userid
     WHERE EXTRACT(MONTH FROM b.createdat) = EXTRACT(MONTH FROM CURRENT_TIMESTAMP)
       AND EXTRACT(YEAR FROM b.createdat) = EXTRACT(YEAR FROM CURRENT_TIMESTAMP)
       AND c.accountnumber NOT ILIKE '%MOTHER%'
       AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
       AND c.isdeleted = FALSE
       AND u.isdeleted = FALSE) AS currentmonthconsumption,
    (SELECT COUNT(*)::int
     FROM tbl_concessioner c
     INNER JOIN tbl_user u ON c.userid = u.userid
     WHERE c.accountnumber NOT ILIKE '%MOTHER%'
       AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
       AND c.isdeleted = FALSE
       AND u.isdeleted = FALSE) AS totalregistered,
    (SELECT COALESCE(SUM(b.billamount + COALESCE(b.penalty, 0.00)), 0.00)
     FROM tbl_billing b
     INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
     INNER JOIN tbl_user u ON c.userid = u.userid
     WHERE b.billstatus = 'Overdue'
       AND c.accountnumber NOT ILIKE '%MOTHER%'
       AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
       AND c.isdeleted = FALSE
       AND u.isdeleted = FALSE) AS totaloverdueamount,
    (SELECT COUNT(DISTINCT b.concessionerid)::int
     FROM tbl_billing b
     INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
     INNER JOIN tbl_user u ON c.userid = u.userid
     WHERE b.billstatus = 'Overdue'
       AND c.accountnumber NOT ILIKE '%MOTHER%'
       AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
       AND c.isdeleted = FALSE
       AND u.isdeleted = FALSE) AS overdueconcessionercount;

-- 13. Arrear overview (excludes Mother Meter, accounts for partial payments)
CREATE OR REPLACE VIEW vw_arrearoverview AS
WITH arrear_rows AS (
    SELECT
        c.concessionerid,
        c.accountnumber,
        u.firstname,
        u.lastname,
        d.districtname,
        b.periodid,
        per.periodend,
        COALESCE(b.penalty, 0.00) AS penalty,
        GREATEST(b.billamount + COALESCE(b.penalty, 0.00) - COALESCE(ps.totalpaid, 0.00), 0.00) AS outstandingamount
    FROM tbl_billing b
    INNER JOIN tbl_concessioner c ON b.concessionerid = c.concessionerid
    INNER JOIN tbl_user u ON c.userid = u.userid
    LEFT JOIN tbl_district d ON c.districtid = d.districtid
    INNER JOIN tbl_period per ON b.periodid = per.periodid
    LEFT JOIN vw_advancedreport_billingpaymentsummary ps ON ps.billingid = b.billingid
    WHERE c.isdeleted = FALSE
      AND u.isdeleted = FALSE
      AND b.billstatus IN ('Unpaid', 'Overdue', 'Partial')
      AND c.accountnumber NOT ILIKE '%MOTHER%'
      AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
)
SELECT
    concessionerid,
    accountnumber,
    firstname,
    lastname,
    districtname,
    SUM(outstandingamount) AS totalarrears,
    SUM(penalty) AS totalpenalty,
    COUNT(DISTINCT periodid)::int AS monthswithbalance,
    MIN(periodend) AS earliestarrearperiod,
    MAX(periodend) AS latestarrearperiod
FROM arrear_rows
WHERE outstandingamount > 0
GROUP BY concessionerid, accountnumber, firstname, lastname, districtname
HAVING SUM(outstandingamount) > 0;

-- 14. Membership distribution (excludes Mother Meter)
CREATE OR REPLACE VIEW vw_membershipdistribution AS
SELECT
    m.membershipname,
    COUNT(CASE
        WHEN c.isdeleted = FALSE
         AND u.isdeleted = FALSE
         AND c.accountnumber NOT ILIKE '%MOTHER%'
         AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
        THEN c.concessionerid
    END)::int AS totalcustomers
FROM tbl_membership m
LEFT JOIN tbl_concessioner c ON m.membershipid = c.membershipid AND c.isdeleted = FALSE
LEFT JOIN tbl_user u ON c.userid = u.userid AND u.isdeleted = FALSE
GROUP BY m.membershipname;

-- 15. High-risk collection / aging receivables (excludes Mother Meter)
CREATE OR REPLACE VIEW vw_highriskcollection AS
SELECT
    c.concessionerid,
    c.accountnumber,
    BTRIM(CONCAT(COALESCE(u.firstname, ''), ' ', COALESCE(u.lastname, ''))) AS fullname,
    u.firstname,
    u.lastname,
    d.districtname,
    m.membershipname,
    COALESCE(s.unpaidbillcount, 0)::int AS unpaidbillcount,
    COALESCE(s.totaloutstanding, 0.00) AS totaldebt,
    COALESCE(s.totalwaterconsumed, 0)::int AS totalwaterused,
    COALESCE(s.bucketcurrent, 0.00) AS bucketcurrent,
    COALESCE(s.bucket1_30, 0.00) AS bucket1_30,
    COALESCE(s.bucket31_60, 0.00) AS bucket31_60,
    COALESCE(s.bucket61_90, 0.00) AS bucket61_90,
    COALESCE(s.bucketover90, 0.00) AS bucketover90
FROM tbl_concessioner c
INNER JOIN tbl_user u ON c.userid = u.userid
LEFT JOIN tbl_district d ON c.districtid = d.districtid
LEFT JOIN tbl_membership m ON c.membershipid = m.membershipid
INNER JOIN vw_advancedreport_concessionerbillingsummary s ON c.concessionerid = s.concessionerid
WHERE c.isdeleted = FALSE
  AND u.isdeleted = FALSE
  AND c.accountnumber NOT ILIKE '%MOTHER%'
  AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
  AND s.totaloutstanding > 0;

-- 16. Disconnection queue (3+ unpaid/overdue months, excludes Mother Meter)
CREATE OR REPLACE VIEW vw_disconnectionqueue AS
SELECT
    c.concessionerid,
    c.accountnumber,
    BTRIM(CONCAT(COALESCE(u.firstname, ''), ' ', COALESCE(u.lastname, ''))) AS fullname,
    COUNT(b.billingid)::int AS overduemonths,
    COALESCE(SUM(GREATEST(b.billamount + COALESCE(b.penalty, 0.00) - COALESCE(ps.totalpaid, 0.00), 0.00)), 0.00) AS totaloutstanding
FROM tbl_concessioner c
INNER JOIN tbl_user u ON c.userid = u.userid
INNER JOIN tbl_billing b ON c.concessionerid = b.concessionerid
LEFT JOIN vw_advancedreport_billingpaymentsummary ps ON ps.billingid = b.billingid
WHERE b.billstatus IN ('Unpaid', 'Overdue', 'Partial')
  AND c.accountnumber NOT ILIKE '%MOTHER%'
  AND UPPER(BTRIM(COALESCE(u.firstname, ''))) <> 'MOTHER METER'
  AND c.isdeleted = FALSE
  AND u.isdeleted = FALSE
GROUP BY c.concessionerid, c.accountnumber, u.firstname, u.lastname
HAVING COUNT(b.billingid) >= 3;

COMMIT;
