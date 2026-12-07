using System.Collections.Generic;
using AquentaLibrary.Models;
using Dapper;

namespace AquentaLibrary.Repositories
{
    public class DistrictRepository : GenericRepository<DistrictModel>
    {
        public bool AddDistrict(DistrictModel district)
        {
            return Add(district);
        }

        public bool DeleteDistrict(int id)
        {
            return Delete(id);
        }

        public IEnumerable<DistrictModel> GetAllDistrict()
        {
            const string sql = "SELECT districtid, districtname FROM tbl_district ORDER BY districtid;";
            using var conn = CreateConnection();
            return conn.Query<DistrictModel>(sql);
        }

        public DistrictModel GetDistrictById(int id)
        {
            const string sql = "SELECT districtid, districtname FROM tbl_district WHERE districtid = @DistrictId;";
            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<DistrictModel>(sql, new { DistrictId = id });
        }

        public int InsertDistrict(DistrictModel district)
        {
            const string sql = "INSERT INTO tbl_district (districtname) VALUES (@DistrictName) RETURNING districtid;";
            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql, new { district.DistrictName });
        }

        public int UpdateDistrictSP(DistrictModel district)
        {
            const string sql = "UPDATE tbl_district SET districtname = @DistrictName WHERE districtid = @DistrictId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { district.DistrictId, district.DistrictName });
        }

        public int DeleteDistrictSP(int id)
        {
            const string sql = "DELETE FROM tbl_district WHERE districtid = @DistrictId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { DistrictId = id });
        }

        public bool UpdateDistrict(DistrictModel district)
        {
            return Update(district);
        }
    }
}
