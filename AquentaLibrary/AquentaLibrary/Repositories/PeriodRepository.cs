using System.Collections.Generic;
using AquentaLibrary.Models;
using Dapper;

namespace AquentaLibrary.Repositories
{
    public class PeriodRepository : GenericRepository<PeriodModel>
    {
        public bool AddPeriod(PeriodModel period)
        {
            using (var conn = CreateConnection())
            {
                bool exists = conn.ExecuteScalar<bool>(
                    "SELECT EXISTS (SELECT 1 FROM tbl_period WHERE DATE_TRUNC('month', periodstart) = DATE_TRUNC('month', @PeriodStart::timestamp));",
                    new { period.PeriodStart });
                if (exists)
                {
                    throw new System.InvalidOperationException("This month already exists.");
                }
            }
            return Add(period);
        }

        public bool DeletePeriod(int id)
        {
            return Delete(id);
        }

        public IEnumerable<PeriodModel> GetAllPeriod()
        {
            const string sql = "SELECT periodid, periodstart, periodend FROM tbl_period ORDER BY periodid DESC;";
            using var conn = CreateConnection();
            return conn.Query<PeriodModel>(sql);
        }

        public PeriodModel GetPeriodById(int id)
        {
            const string sql = "SELECT periodid, periodstart, periodend FROM tbl_period WHERE periodid = @PeriodId;";
            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<PeriodModel>(sql, new { PeriodId = id });
        }

        public PeriodModel GetLatestPeriod()
        {
            const string sql = "SELECT periodid, periodstart, periodend FROM tbl_period ORDER BY periodend DESC LIMIT 1;";
            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<PeriodModel>(sql);
        }

        public int InsertPeriod(PeriodModel period)
        {
            const string sql = "INSERT INTO tbl_period (periodstart, periodend) VALUES (@PeriodStart, @PeriodEnd) RETURNING periodid;";
            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql, new { period.PeriodStart, period.PeriodEnd });
        }

        public int UpdatePeriodSP(PeriodModel period)
        {
            const string sql = "UPDATE tbl_period SET periodstart = @PeriodStart, periodend = @PeriodEnd WHERE periodid = @PeriodId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { period.PeriodId, period.PeriodStart, period.PeriodEnd });
        }

        public int DeletePeriodSP(int id)
        {
            const string sql = "DELETE FROM tbl_period WHERE periodid = @PeriodId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { PeriodId = id });
        }

        public bool UpdatePeriod(PeriodModel period)
        {
            return Update(period);
        }
    }
}
