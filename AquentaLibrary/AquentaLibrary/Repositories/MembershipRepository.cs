using System.Collections.Generic;
using AquentaLibrary.Models;
using Dapper;

namespace AquentaLibrary.Repositories
{
    public class MembershipRepository : GenericRepository<MembershipModel>
    {
        public bool AddMembership(MembershipModel membership)
        {
            return Add(membership);
        }

        public bool DeleteMembership(int id)
        {
            return Delete(id);
        }

        public IEnumerable<MembershipModel> GetAllMembership()
        {
            const string sql = "SELECT membershipid, membershipname, discountrate FROM tbl_membership ORDER BY membershipid;";
            using var conn = CreateConnection();
            return conn.Query<MembershipModel>(sql);
        }

        public MembershipModel GetMembershipById(int id)
        {
            const string sql = "SELECT membershipid, membershipname, discountrate FROM tbl_membership WHERE membershipid = @MembershipId;";
            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<MembershipModel>(sql, new { MembershipId = id });
        }

        public int InsertMembership(MembershipModel membership)
        {
            const string sql = "INSERT INTO tbl_membership (membershipname, discountrate) VALUES (@MembershipName, @DiscountRate) RETURNING membershipid;";
            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql, new { membership.MembershipName, membership.DiscountRate });
        }

        public int UpdateMembershipSP(MembershipModel membership)
        {
            const string sql = "UPDATE tbl_membership SET membershipname = @MembershipName, discountrate = @DiscountRate WHERE membershipid = @MembershipId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { membership.MembershipId, membership.MembershipName, membership.DiscountRate });
        }

        public int DeleteMembershipSP(int id)
        {
            const string sql = "DELETE FROM tbl_membership WHERE membershipid = @MembershipId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { MembershipId = id });
        }

        public bool UpdateMembership(MembershipModel membership)
        {
            return Update(membership);
        }
    }
}
