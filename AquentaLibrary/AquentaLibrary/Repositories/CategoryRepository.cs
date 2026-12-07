using System.Collections.Generic;
using AquentaLibrary.Models;
using Dapper;

namespace AquentaLibrary.Repositories
{
    public class CategoryRepository : GenericRepository<CategoryModel>
    {
        public bool AddCategory(CategoryModel category)
        {
            return Add(category);
        }

        public bool DeleteCategory(int id)
        {
            return Delete(id);
        }

        public IEnumerable<CategoryModel> GetAllCategory()
        {
            const string sql = "SELECT categoryid, categoryname FROM tbl_category ORDER BY categoryid;";
            using var conn = CreateConnection();
            return conn.Query<CategoryModel>(sql);
        }

        public CategoryModel GetCategoryById(int id)
        {
            const string sql = "SELECT categoryid, categoryname FROM tbl_category WHERE categoryid = @CategoryId;";
            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<CategoryModel>(sql, new { CategoryId = id });
        }

        public int InsertCategory(CategoryModel category)
        {
            const string sql = "INSERT INTO tbl_category (categoryname) VALUES (@CategoryName) RETURNING categoryid;";
            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql, new { category.CategoryName });
        }

        public int UpdateCategorySP(CategoryModel category)
        {
            const string sql = "UPDATE tbl_category SET categoryname = @CategoryName WHERE categoryid = @CategoryId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { category.CategoryId, category.CategoryName });
        }

        public int DeleteCategorySP(int id)
        {
            const string sql = "DELETE FROM tbl_category WHERE categoryid = @CategoryId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { CategoryId = id });
        }

        public bool UpdateCategory(CategoryModel category)
        {
            return Update(category);
        }
    }
}
