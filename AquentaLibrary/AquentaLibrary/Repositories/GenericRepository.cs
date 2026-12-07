using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Data;
using System.Linq;
using System.Reflection;
using Dapper;
using Npgsql;

namespace AquentaLibrary.Repositories
{
    public class GenericRepository<T> : IGenericRepository<T> where T : class
    {
        protected string ConnectionString => SqlConnectionResolver.GetWorkingConnectionString();

        protected NpgsqlConnection CreateConnection()
        {
            return new NpgsqlConnection(ConnectionString);
        }

        protected IDbConnection dbConnection => CreateConnection();

        public GenericRepository()
        {
        }

        public virtual IEnumerable<T> GetAll()
        {
            string tableName = GetTableName();
            string query = $"SELECT * FROM {tableName}";

            using var conn = CreateConnection();
            return conn.Query<T>(query);
        }

        public virtual T GetbyId(int id)
        {
            string tableName = GetTableName();
            var keyProp = GetKeyPropertyInfo();
            var keyColumn = GetColumnName(keyProp);
            var paramName = keyProp?.Name ?? "Id";

            string query = $"SELECT * FROM {tableName} WHERE {keyColumn} = @{paramName}";

            var parameters = new DynamicParameters();
            parameters.Add(paramName, id);

            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<T>(query, parameters);
        }

        public virtual bool Add(T Entity)
        {
            string tableName = GetTableName();
            string columns = GetColumnNames();
            string values = GetColumnValues();

            string query = $"INSERT INTO {tableName} ({columns}) VALUES ({values})";

            using var conn = CreateConnection();
            int affectedRow = conn.Execute(query, Entity);
            return affectedRow == 1;
        }

        public virtual bool Update(T Entity)
        {
            string tableName = GetTableName();
            var keyProp = GetKeyPropertyInfo();
            string setClause = GetSetClause(keyProp);
            var keyColumn = GetColumnName(keyProp);
            var paramName = keyProp?.Name ?? "Id";

            string query = $"UPDATE {tableName} SET {setClause} WHERE {keyColumn} = @{paramName}";

            using var conn = CreateConnection();
            int affectedRow = conn.Execute(query, Entity);
            return affectedRow == 1;
        }

        private string GetSetClause(PropertyInfo? keyProp)
        {
            var properties = typeof(T).GetProperties()
                .Where(p => p != keyProp && p.GetCustomAttribute<NotMappedAttribute>() == null);

            var setClause = string.Join(", ", properties.Select(p =>
            {
                var columnAttr = p.GetCustomAttribute<ColumnAttribute>();
                var columnName = (columnAttr != null ? columnAttr.Name : p.Name) ?? p.Name;
                return $"{columnName.ToLowerInvariant()} = @{p.Name}";
            }));
            return setClause;
        }

        public virtual bool Delete(int id)
        {
            string tableName = GetTableName();
            var keyProp = GetKeyPropertyInfo();
            var keyColumn = GetColumnName(keyProp);
            var paramName = keyProp?.Name ?? "Id";

            string query = $"DELETE FROM {tableName} WHERE {keyColumn} = @{paramName}";

            var parameters = new DynamicParameters();
            parameters.Add(paramName, id);

            using var conn = CreateConnection();
            int affectedRow = conn.Execute(query, parameters);
            return affectedRow == 1;
        }

        public string GetTableName()
        {
            var type = typeof(T);
            var tableAttr = type.GetCustomAttribute<TableAttribute>();
            var tableName = tableAttr != null ? tableAttr.Name : type.Name;
            return tableName.ToLowerInvariant();
        }

        public string GetColumnNames(bool excludeKey = true)
        {
            var type = typeof(T);
            var keyProp = GetKeyPropertyInfo();
            var columns = string.Join(", ", type.GetProperties()
                .Where(p => (!excludeKey || p != keyProp) && p.GetCustomAttribute<NotMappedAttribute>() == null)
                .Select(p =>
                {
                    var columnAttr = p.GetCustomAttribute<ColumnAttribute>();
                    var name = (columnAttr != null ? columnAttr.Name : p.Name) ?? p.Name;
                    return name.ToLowerInvariant();
                }));
            return columns;
        }

        public string GetColumnValues(bool excludeKey = true)
        {
            var keyProp = GetKeyPropertyInfo();
            var columnValues = typeof(T).GetProperties()
                .Where(p => (!excludeKey || p != keyProp) && p.GetCustomAttribute<NotMappedAttribute>() == null);
            return string.Join(", ", columnValues.Select(p => $"@{p.Name}"));
        }

        protected PropertyInfo? GetKeyPropertyInfo()
        {
            var props = typeof(T).GetProperties();

            var keyProp = props.FirstOrDefault(p => p.GetCustomAttribute<KeyAttribute>() != null);
            if (keyProp != null)
                return keyProp;

            keyProp = props.FirstOrDefault(p => string.Equals(p.Name, "Id", StringComparison.OrdinalIgnoreCase))
                ?? props.FirstOrDefault(p => p.Name.EndsWith("Id", StringComparison.OrdinalIgnoreCase));

            return keyProp;
        }

        protected string GetColumnName(PropertyInfo? prop)
        {
            if (prop == null)
                return "id";

            var columnAttr = prop.GetCustomAttribute<ColumnAttribute>();
            var name = (columnAttr != null ? columnAttr.Name : prop.Name) ?? prop.Name;
            return name.ToLowerInvariant();
        }

        public int GetTotalActiveConcessioners(string status)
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
    }
}
