using System.Collections.Generic;
using AquentaLibrary.Models;
using Dapper;

namespace AquentaLibrary.Repositories
{
    public class TariffVersionRepository : GenericRepository<TariffVersionModel>
    {
        public IEnumerable<TariffVersionModel> GetAllTariffVersions()
        {
            const string sql = @"
                SELECT tariffversionid, versionname, isactive, createdat
                FROM tbl_tariffversion
                ORDER BY isactive DESC, createdat DESC, tariffversionid DESC;";
            using var conn = CreateConnection();
            return conn.Query<TariffVersionModel>(sql);
        }

        public TariffVersionModel GetTariffVersionById(int id)
        {
            const string sql = @"
                SELECT tariffversionid, versionname, isactive, createdat
                FROM tbl_tariffversion
                WHERE tariffversionid = @TariffVersionId;";
            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<TariffVersionModel>(sql, new { TariffVersionId = id });
        }

        public TariffVersionModel GetActiveTariffVersion()
        {
            const string sql = @"
                SELECT tariffversionid, versionname, isactive, createdat
                FROM tbl_tariffversion
                WHERE isactive = TRUE
                ORDER BY createdat DESC, tariffversionid DESC
                LIMIT 1;";
            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<TariffVersionModel>(sql);
        }

        public int CreateFromCurrentAndSetActive(string versionName)
        {
            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();
            try
            {
                var oldActiveId = conn.QueryFirstOrDefault<int?>(
                    @"SELECT tariffversionid
                      FROM tbl_tariffversion
                      WHERE isactive = TRUE
                      ORDER BY createdat DESC, tariffversionid DESC
                      LIMIT 1;",
                    transaction: tx);

                conn.Execute(
                    "UPDATE tbl_tariffversion SET isactive = FALSE WHERE isactive = TRUE;",
                    transaction: tx);

                var newId = conn.QuerySingle<int>(
                    @"INSERT INTO tbl_tariffversion (versionname, isactive, createdat)
                      VALUES (@NewVersionName, TRUE, NOW())
                      RETURNING tariffversionid;",
                    new { NewVersionName = versionName },
                    transaction: tx);

                if (oldActiveId.HasValue)
                {
                    conn.Execute(
                        @"INSERT INTO tbl_tariffrate (categoryid, tariffversionid, cubicmeter, amount)
                          SELECT categoryid, @NewId, cubicmeter, amount
                          FROM tbl_tariffrate
                          WHERE tariffversionid = @OldActiveId;",
                        new { NewId = newId, OldActiveId = oldActiveId.Value },
                        transaction: tx);
                }

                tx.Commit();
                return newId;
            }
            catch
            {
                tx.Rollback();
                throw;
            }
        }

        public int SetActive(int id)
        {
            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();
            try
            {
                conn.Execute(
                    "UPDATE tbl_tariffversion SET isactive = FALSE WHERE isactive = TRUE;",
                    transaction: tx);

                var affected = conn.Execute(
                    "UPDATE tbl_tariffversion SET isactive = TRUE WHERE tariffversionid = @TariffVersionId;",
                    new { TariffVersionId = id },
                    transaction: tx);

                tx.Commit();
                return affected;
            }
            catch
            {
                tx.Rollback();
                throw;
            }
        }

        public int UpdateTariffVersionName(int id, string newName)
        {
            const string sql = @"
                UPDATE tbl_tariffversion
                SET versionname = @NewName
                WHERE tariffversionid = @TariffVersionId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { TariffVersionId = id, NewName = newName });
        }

        public int DeleteTariffVersionSP(int id)
        {
            using var conn = CreateConnection();
            conn.Open();
            using var tx = conn.BeginTransaction();
            try
            {
                conn.Execute(
                    "DELETE FROM tbl_tariffrate WHERE tariffversionid = @TariffVersionId;",
                    new { TariffVersionId = id },
                    transaction: tx);

                var affected = conn.Execute(
                    "DELETE FROM tbl_tariffversion WHERE tariffversionid = @TariffVersionId;",
                    new { TariffVersionId = id },
                    transaction: tx);

                tx.Commit();
                return affected;
            }
            catch
            {
                tx.Rollback();
                throw;
            }
        }
    }
}
