using AquentaAPI.Services;
using AquentaLibrary.Models;
using AquentaLibrary.Services;
using Microsoft.AspNetCore.Mvc;

namespace AquentaAPI.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class CategoryController : Controller
    {
        private readonly CategoryServices categoryServices = new CategoryServices();
        private readonly ReferenceCache _cache;

        public CategoryController(ReferenceCache cache)
        {
            _cache = cache;
        }

        [HttpPost]
        public ActionResult<bool> AddCategory(CategoryModel category)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");
            var result = categoryServices.Add(category);
            if (result) _cache.InvalidateCategories();
            return Ok(result);
        }

        [HttpPut]
        public ActionResult<bool> UpdateCategory(CategoryModel category)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");
            var result = categoryServices.Update(category);
            if (result) _cache.InvalidateCategories();
            return Ok(result);
        }

        [HttpGet]
        public ActionResult GetAllCategory()
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var categories = _cache.GetOrCreateCategories(() => categoryServices.GetAll());
            return Ok(categories);
        }

        [HttpGet("{id}")]
        public ActionResult GetByCategoryId(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var category = categoryServices.GetbyId(id);
            if (category == null) return NotFound("Category not found.");
            return Ok(category);
        }

        [HttpDelete]
        public ActionResult<bool> DeleteCategory(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");
            var result = categoryServices.Delete(id);
            if (result) _cache.InvalidateCategories();
            return Ok(result);
        }
    }
}
