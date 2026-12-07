using AquentaAPI.Services;
using AquentaLibrary.Models;
using AquentaLibrary.Services;
using Microsoft.AspNetCore.Mvc;

namespace AquentaAPI.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class DistrictController : Controller
    {
        private readonly DistrictServices districtServices = new DistrictServices();
        private readonly ReferenceCache _cache;

        public DistrictController(ReferenceCache cache)
        {
            _cache = cache;
        }

        [HttpPost]
        public ActionResult<bool> AddDistrict(DistrictModel district)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");
            var result = districtServices.Add(district);
            if (result) _cache.InvalidateDistricts();
            return Ok(result);
        }

        [HttpPut]
        public ActionResult<bool> UpdateDistrict(DistrictModel district)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");
            var result = districtServices.Update(district);
            if (result) _cache.InvalidateDistricts();
            return Ok(result);
        }

        [HttpGet]
        public ActionResult GetAllDistrict()
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var district = _cache.GetOrCreateDistricts(() => districtServices.GetAll());
            return Ok(district);
        }

        [HttpGet("{id}")]
        public ActionResult GetDistrictById(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var district = districtServices.GetbyId(id);
            if (district == null) return NotFound("District not found.");
            return Ok(district);
        }

        [HttpDelete]
        public ActionResult<bool> DeleteDistrict(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");
            var result = districtServices.Delete(id);
            if (result) _cache.InvalidateDistricts();
            return Ok(result);
        }
    }
}
