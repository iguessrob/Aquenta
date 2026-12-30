using System;
using System.Collections.Generic;
using AquentaLibrary.Models;
using Dapper;

namespace AquentaLibrary.Repositories
{
    public class UserRepository : GenericRepository<UserModel>
    {
        public bool AddUser(UserModel user)
        {
            if (user.CreatedAt == default)
            {
                user.CreatedAt = DateTime.UtcNow;
            }
            return Add(user);
        }

        public bool DeleteUser(int id)
        {
            return Delete(id);
        }

        public IEnumerable<UserModel> GetAllUser()
        {
            const string sql = @"
                SELECT userid, username, pass, firstname, lastname, userrole, createdat, isdeleted
                FROM tbl_user
                ORDER BY userid;";
            using var conn = CreateConnection();
            return conn.Query<UserModel>(sql);
        }

        public UserModel GetUserById(int id)
        {
            const string sql = @"
                SELECT userid, username, pass, firstname, lastname, userrole, createdat, isdeleted
                FROM tbl_user
                WHERE userid = @UserId;";
            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<UserModel>(sql, new { UserId = id });
        }

        public UserModel GetUserByUsername(string username)
        {
            const string sql = @"
                SELECT userid, username, pass, firstname, lastname, userrole, createdat, isdeleted
                FROM tbl_user
                WHERE username = @Username;";
            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<UserModel>(sql, new { Username = username });
        }

        public UserModel GetUserByEmailOrAccount(string identifier)
        {
            const string sql = @"
                SELECT u.userid, u.username, u.pass, u.firstname, u.lastname, u.userrole, u.createdat, u.isdeleted
                FROM tbl_user u
                LEFT JOIN tbl_concessioner c ON u.userid = c.userid AND c.isdeleted = FALSE
                WHERE (c.emailaddress = @Identifier OR c.accountnumber = @Identifier OR u.username = @Identifier)
                  AND u.isdeleted = FALSE
                LIMIT 1;";

            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<UserModel>(sql, new { Identifier = identifier });
        }

        public int InsertUser(UserModel user)
        {
            const string sql = @"
                INSERT INTO tbl_user (username, pass, firstname, lastname, userrole, createdat, isdeleted)
                VALUES (@UserName, @Pass, @FirstName, @LastName, @UserRole, @CreatedAt, @IsDeleted)
                RETURNING userid;";

            if (user.CreatedAt == default)
            {
                user.CreatedAt = DateTime.UtcNow;
            }

            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql, user);
        }

        public int UpdateUserSP(UserModel user)
        {
            const string sql = @"
                UPDATE tbl_user
                SET username = @UserName,
                    pass = @Pass,
                    firstname = @FirstName,
                    lastname = @LastName,
                    userrole = @UserRole
                WHERE userid = @UserId;";

            using var conn = CreateConnection();
            return conn.Execute(sql, user);
        }

        public int DeleteUserSoft(int id)
        {
            const string sql = "UPDATE tbl_user SET isdeleted = TRUE WHERE userid = @UserId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { UserId = id });
        }

        public int DeleteUserPermanent(int id)
        {
            const string sql = "DELETE FROM tbl_user WHERE userid = @UserId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { UserId = id });
        }

        public bool UpdateUser(UserModel user)
        {
            const string sql = @"
                UPDATE tbl_user
                SET username = @UserName,
                    pass = COALESCE(NULLIF(@Pass, ''), pass),
                    firstname = @FirstName,
                    lastname = @LastName,
                    userrole = @UserRole,
                    createdat = CASE WHEN @CreatedAt > TIMESTAMP '1900-01-01' THEN @CreatedAt ELSE createdat END,
                    isdeleted = @IsDeleted
                WHERE userid = @UserId;";

            using var conn = CreateConnection();
            return conn.Execute(sql, user) == 1;
        }

        public bool UpdatePassword(int userId, string newPassword)
        {
            string hashedPassword = BCrypt.Net.BCrypt.EnhancedHashPassword(newPassword);
            const string sql = "UPDATE tbl_user SET pass = @Password WHERE userid = @UserId;";
            using var conn = CreateConnection();
            int affected = conn.Execute(sql, new { UserId = userId, Password = hashedPassword });
            return affected == 1;
        }
    }
}
