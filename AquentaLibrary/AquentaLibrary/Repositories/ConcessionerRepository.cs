using System;
using System.Collections.Generic;
using AquentaLibrary.Models;
using Dapper;
using Npgsql;

namespace AquentaLibrary.Repositories
{
    public class ConcessionerRepository : GenericRepository<ConcessionerModel>
    {
        private readonly ReportRepository _reportRepository = new ReportRepository();

        public bool AddConcessioner(ConcessionerModel concessioner)
        {
            return InsertConcessioner(concessioner) > 0;
        }

        public bool DeleteConcessioner(int id)
        {
            return DeleteConcessionerSP(id) == 1;
        }

        public IEnumerable<ConcessionerModel> GetAllConcessioner()
        {
            const string sql = @"
                SELECT
                    concessionerid,
                    userid,
                    categoryid,
                    membershipid,
                    districtid,
                    accountnumber,
                    accountorder,
                    meternumber,
                    address,
                    contactnumber,
                    emailaddress,
                    status,
                    isdeleted,
                    accounttype
                FROM vw_concessionerordered
                WHERE isdeleted = FALSE
                ORDER BY sortdistrictorder, accountorder, concessionerid;";

            using var conn = CreateConnection();
            return conn.Query<ConcessionerModel>(sql);
        }

        public IEnumerable<ConcessionerModel> GetAllActiveConcessioner()
        {
            const string sql = @"
                SELECT
                    concessionerid,
                    userid,
                    categoryid,
                    membershipid,
                    districtid,
                    accountnumber,
                    accountorder,
                    meternumber,
                    address,
                    contactnumber,
                    emailaddress,
                    status,
                    isdeleted,
                    accounttype
                FROM vw_concessionerordered
                WHERE status = 'Active'
                  AND isdeleted = FALSE
                ORDER BY sortdistrictorder, accountorder, concessionerid;";

            using var conn = CreateConnection();
            return conn.Query<ConcessionerModel>(sql);
        }

        public ConcessionerModel GetConcessionerById(int id)
        {
            const string sql = @"
                SELECT
                    concessionerid,
                    userid,
                    categoryid,
                    membershipid,
                    districtid,
                    accountnumber,
                    accountorder,
                    meternumber,
                    address,
                    contactnumber,
                    emailaddress,
                    status,
                    isdeleted,
                    accounttype
                FROM tbl_concessioner
                WHERE concessionerid = @ConcessionerId
                  AND isdeleted = FALSE;";

            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<ConcessionerModel>(sql, new { ConcessionerId = id });
        }

        public IEnumerable<ConcessionerModel> GetConcessionerByStatus(string status)
        {
            const string sql = @"
                SELECT
                    concessionerid,
                    userid,
                    categoryid,
                    membershipid,
                    districtid,
                    accountnumber,
                    accountorder,
                    meternumber,
                    address,
                    contactnumber,
                    emailaddress,
                    status,
                    isdeleted,
                    accounttype
                FROM vw_concessionerordered
                WHERE status = @Status
                  AND isdeleted = FALSE
                ORDER BY sortdistrictorder, accountorder, concessionerid;";

            using var conn = CreateConnection();
            return conn.Query<ConcessionerModel>(sql, new { Status = status });
        }

        public IEnumerable<ConcessionerModel> GetConcessionerByDistrictId(int districtId)
        {
            const string sql = @"
                SELECT
                    concessionerid,
                    userid,
                    categoryid,
                    membershipid,
                    districtid,
                    accountnumber,
                    accountorder,
                    meternumber,
                    address,
                    contactnumber,
                    emailaddress,
                    status,
                    isdeleted,
                    accounttype
                FROM vw_concessionerordered
                WHERE districtid = @DistrictId
                  AND isdeleted = FALSE
                ORDER BY accountorder, concessionerid;";

            using var conn = CreateConnection();
            return conn.Query<ConcessionerModel>(sql, new { DistrictId = districtId });
        }

        public IEnumerable<ConcessionerModel> GetConcessionerByUserId(int userId)
        {
            const string sql = @"
                SELECT
                    concessionerid,
                    userid,
                    categoryid,
                    membershipid,
                    districtid,
                    accountnumber,
                    accountorder,
                    meternumber,
                    address,
                    contactnumber,
                    emailaddress,
                    status,
                    isdeleted,
                    accounttype
                FROM vw_concessionerordered
                WHERE userid = @UserId
                  AND isdeleted = FALSE
                ORDER BY sortdistrictorder, accountorder, concessionerid;";

            using var conn = CreateConnection();
            return conn.Query<ConcessionerModel>(sql, new { UserId = userId });
        }

        public int InsertConcessioner(ConcessionerModel concessioner)
        {
            if (concessioner.AccountOrder < 1)
            {
                throw new InvalidOperationException("AccountOrder must be a positive whole number.");
            }

            if (concessioner.AccountType != "Concessioner" && concessioner.AccountType != "Mother Meter")
            {
                throw new InvalidOperationException("Account type must be Concessioner or Mother Meter.");
            }

            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();
            try
            {
                LockAccountOrder(conn, tx);
                var duplicateExists = conn.ExecuteScalar<bool>(
                    @"SELECT EXISTS (
                          SELECT 1
                          FROM tbl_concessioner
                          WHERE UPPER(BTRIM(accountnumber)) = UPPER(BTRIM(@AccountNumber))
                            AND isdeleted = FALSE
                      );",
                    new { concessioner.AccountNumber },
                    transaction: tx);

                if (duplicateExists)
                {
                    throw new InvalidOperationException("Account number already exists.");
                }

                conn.Execute(
                    @"UPDATE tbl_concessioner
                      SET accountorder = accountorder + 1
                      WHERE districtid = @DistrictId
                        AND accountorder >= @AccountOrder
                        AND isdeleted = FALSE;",
                    new { concessioner.DistrictId, concessioner.AccountOrder },
                    transaction: tx);

                var newId = conn.QuerySingle<int>(
                    @"INSERT INTO tbl_concessioner (
                          userid, categoryid, membershipid, districtid, accountnumber, accountorder,
                          meternumber, address, contactnumber, emailaddress, status, isdeleted, accounttype
                      )
                      VALUES (
                          @UserId, @CategoryId, @MembershipId, @DistrictId, @AccountNumber, @AccountOrder,
                          @MeterNumber, @Address, @ContactNumber, @EmailAddress, @Status, FALSE, @AccountType
                      )
                      RETURNING concessionerid;",
                    new
                    {
                        concessioner.UserId,
                        concessioner.CategoryId,
                        concessioner.MembershipId,
                        concessioner.DistrictId,
                        concessioner.AccountNumber,
                        concessioner.AccountOrder,
                        MeterNumber = concessioner.MeterNumber ?? string.Empty,
                        Address = concessioner.Address ?? string.Empty,
                        ContactNumber = concessioner.ContactNumber ?? string.Empty,
                        concessioner.EmailAddress,
                        concessioner.Status,
                        concessioner.AccountType
                    },
                    transaction: tx);

                // A number past the end of the list becomes the next free one
                ResequenceDistrict(conn, tx, concessioner.DistrictId);

                tx.Commit();
                return newId;
            }
            catch
            {
                tx.Rollback();
                throw;
            }
        }

        public int UpdateConcessionerSP(ConcessionerModel concessioner)
        {
            if (concessioner.AccountOrder < 1)
            {
                throw new InvalidOperationException("AccountOrder must be a positive whole number.");
            }

            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();
            try
            {
                LockAccountOrder(conn, tx);
                var current = conn.QueryFirstOrDefault<(int DistrictId, int AccountOrder)?>(
                    @"SELECT districtid, accountorder
                      FROM tbl_concessioner
                      WHERE concessionerid = @ConcessionerId
                        AND isdeleted = FALSE;",
                    new { concessioner.ConcessionerId },
                    transaction: tx);

                if (current == null)
                {
                    throw new InvalidOperationException("Concessioner not found.");
                }

                int currentDistrictId = current.Value.DistrictId;
                int currentAccountOrder = current.Value.AccountOrder;

                if (currentDistrictId == concessioner.DistrictId && currentAccountOrder != concessioner.AccountOrder)
                {
                    if (concessioner.AccountOrder > currentAccountOrder)
                    {
                        conn.Execute(
                            @"UPDATE tbl_concessioner
                              SET accountorder = accountorder - 1
                              WHERE districtid = @DistrictId
                                AND isdeleted = FALSE
                                AND accountorder > @CurrentAccountOrder
                                AND accountorder <= @AccountOrder;",
                            new { concessioner.DistrictId, CurrentAccountOrder = currentAccountOrder, concessioner.AccountOrder },
                            transaction: tx);
                    }
                    else
                    {
                        conn.Execute(
                            @"UPDATE tbl_concessioner
                              SET accountorder = accountorder + 1
                              WHERE districtid = @DistrictId
                                AND isdeleted = FALSE
                                AND accountorder >= @AccountOrder
                                AND accountorder < @CurrentAccountOrder;",
                            new { concessioner.DistrictId, CurrentAccountOrder = currentAccountOrder, concessioner.AccountOrder },
                            transaction: tx);
                    }
                }
                else if (currentDistrictId != concessioner.DistrictId)
                {
                    conn.Execute(
                        @"UPDATE tbl_concessioner
                          SET accountorder = accountorder - 1
                          WHERE districtid = @CurrentDistrictId
                            AND isdeleted = FALSE
                            AND accountorder > @CurrentAccountOrder;",
                        new { CurrentDistrictId = currentDistrictId, CurrentAccountOrder = currentAccountOrder },
                        transaction: tx);

                    conn.Execute(
                        @"UPDATE tbl_concessioner
                          SET accountorder = accountorder + 1
                          WHERE districtid = @DistrictId
                            AND isdeleted = FALSE
                            AND accountorder >= @AccountOrder;",
                        new { concessioner.DistrictId, concessioner.AccountOrder },
                        transaction: tx);
                }

                int rowsAffected = conn.Execute(
                    @"UPDATE tbl_concessioner
                      SET userid = @UserId,
                          categoryid = @CategoryId,
                          membershipid = @MembershipId,
                          districtid = @DistrictId,
                          accountnumber = @AccountNumber,
                          accountorder = @AccountOrder,
                          meternumber = @MeterNumber,
                          address = @Address,
                          contactnumber = @ContactNumber,
                          emailaddress = @EmailAddress,
                          status = @Status
                      WHERE concessionerid = @ConcessionerId;",
                    new
                    {
                        concessioner.ConcessionerId,
                        concessioner.UserId,
                        concessioner.CategoryId,
                        concessioner.MembershipId,
                        concessioner.DistrictId,
                        concessioner.AccountNumber,
                        concessioner.AccountOrder,
                        MeterNumber = concessioner.MeterNumber ?? string.Empty,
                        Address = concessioner.Address ?? string.Empty,
                        ContactNumber = concessioner.ContactNumber ?? string.Empty,
                        concessioner.EmailAddress,
                        concessioner.Status
                    },
                    transaction: tx);

                ResequenceDistrict(conn, tx, currentDistrictId);
                if (currentDistrictId != concessioner.DistrictId)
                {
                    ResequenceDistrict(conn, tx, concessioner.DistrictId);
                }

                tx.Commit();
                return rowsAffected;
            }
            catch
            {
                tx.Rollback();
                throw;
            }
        }

        /// <summary>
        /// One account order change at a time, so two admins can never give out the same number.
        /// </summary>
        private static void LockAccountOrder(NpgsqlConnection conn, NpgsqlTransaction tx)
        {
            conn.Execute("SELECT pg_advisory_xact_lock(724001);", transaction: tx);
        }

        private static void ResequenceDistrict(NpgsqlConnection conn, NpgsqlTransaction tx, int districtId)
        {
            const string sql = @"
                WITH ordered AS (
                    SELECT concessionerid,
                           ROW_NUMBER() OVER (ORDER BY accountorder, concessionerid)::int AS new_order
                    FROM tbl_concessioner
                    WHERE districtid = @DistrictId
                      AND isdeleted = FALSE
                )
                UPDATE tbl_concessioner c
                SET accountorder = o.new_order
                FROM ordered o
                WHERE c.concessionerid = o.concessionerid;";

            conn.Execute(sql, new { DistrictId = districtId }, transaction: tx);
        }

        public bool UpdateConcessioner(ConcessionerModel concessioner)
        {
            return UpdateConcessionerSP(concessioner) == 1;
        }

        public int DeleteConcessionerSP(int id)
        {
            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();
            try
            {
                LockAccountOrder(conn, tx);
                var target = conn.QueryFirstOrDefault<(int DistrictId, int AccountOrder)?>(
                    @"SELECT districtid, accountorder
                      FROM tbl_concessioner
                      WHERE concessionerid = @ConcessionerId
                        AND isdeleted = FALSE;",
                    new { ConcessionerId = id },
                    transaction: tx);

                if (target == null)
                {
                    tx.Rollback();
                    return 0;
                }

                // Records with bills are kept: closed accounts are set to Inactive instead
                bool hasBills = conn.ExecuteScalar<bool>(
                    "SELECT EXISTS (SELECT 1 FROM tbl_billing WHERE concessionerid = @ConcessionerId);",
                    new { ConcessionerId = id },
                    transaction: tx);
                if (hasBills)
                {
                    throw new InvalidOperationException(
                        "This customer already has bills, so the record must be kept. Edit the customer and set the status to Inactive instead.");
                }

                // Close the login too, unless another account still uses it
                conn.Execute(
                    @"UPDATE tbl_user u
                      SET isdeleted = TRUE
                      FROM tbl_concessioner c
                      WHERE c.concessionerid = @ConcessionerId
                        AND u.userid = c.userid
                        AND u.userrole = 'Concessioner'
                        AND NOT EXISTS (
                            SELECT 1 FROM tbl_concessioner o
                            WHERE o.userid = c.userid AND o.concessionerid <> c.concessionerid AND o.isdeleted = FALSE
                        );",
                    new { ConcessionerId = id },
                    transaction: tx);

                int deletedRows = conn.Execute(
                    "UPDATE tbl_concessioner SET isdeleted = TRUE WHERE concessionerid = @ConcessionerId;",
                    new { ConcessionerId = id },
                    transaction: tx);

                conn.Execute(
                    @"UPDATE tbl_concessioner
                      SET accountorder = accountorder - 1
                      WHERE districtid = @DistrictId
                        AND isdeleted = FALSE
                        AND accountorder > @AccountOrder;",
                    new { target.Value.DistrictId, target.Value.AccountOrder },
                    transaction: tx);

                tx.Commit();
                return deletedRows;
            }
            catch
            {
                tx.Rollback();
                throw;
            }
        }

        public int GetTotalConcessioners()
        {
            // The mother meter only tracks water, so it is not counted as a customer
            const string sql = @"
                SELECT COUNT(c.concessionerid)::int
                FROM tbl_concessioner c
                INNER JOIN tbl_user u ON u.userid = c.userid
                WHERE c.isdeleted = FALSE
                  AND c.accounttype <> 'Mother Meter';";
            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql);
        }

        public new int GetTotalActiveConcessioners(string status)
        {
            return base.GetTotalActiveConcessioners(status);
        }

        public IEnumerable<dynamic> GetActiveCustomerDebtAndUsageSummary()
        {
            return _reportRepository.GetActiveCustomerDebtAndUsageSummary();
        }

        public IEnumerable<dynamic> GetDelinquentCustomersReport()
        {
            return _reportRepository.GetDelinquentCustomersReport();
        }

        public dynamic GetCustomerAccountDetailReport(int concessionerId)
        {
            return _reportRepository.GetCustomerAccountDetailReport(concessionerId);
        }
    }
}
