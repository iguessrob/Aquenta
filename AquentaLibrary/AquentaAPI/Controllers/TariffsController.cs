using AquentaAPI.Services;
using AquentaLibrary.Models;
using AquentaLibrary.Services;
using Microsoft.AspNetCore.Mvc;

namespace AquentaAPI.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class TariffsController : Controller
    {
        private readonly TariffsServices tariffsServices = new TariffsServices();
        private readonly ReferenceCache _cache;

        public TariffsController(ReferenceCache cache)
        {
            _cache = cache;
        }

        [HttpPost]
        public ActionResult<bool> AddTariffs([FromBody] TariffsModel tariffs)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            if (tariffs == null) return BadRequest("Tariff data is required.");

            try
            {
                var result = tariffsServices.Add(tariffs);
                if (result) _cache.InvalidateTariffs();
                return Ok(result);
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(ex.Message);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        [HttpPut]
        public ActionResult<bool> UpdateTariffs([FromBody] TariffsModel tariffs)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            if (tariffs == null) return BadRequest("Tariff data is required.");

            try
            {
                var result = tariffsServices.Update(tariffs);
                if (result) _cache.InvalidateTariffs();
                return Ok(result);
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(ex.Message);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        [HttpGet]
        public ActionResult GetAllTariffs()
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var tariffs = _cache.GetOrCreateTariffs(() => tariffsServices.GetAll());
            return Ok(tariffs);
        }

        [HttpGet("active")]
        public ActionResult GetActiveTariffs()
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var tariffs = _cache.GetOrCreateActiveTariffs(() => tariffsServices.GetActiveTariffRates());
            return Ok(tariffs);
        }

        [HttpGet("by-category/{categoryId}")]
        public ActionResult GetTariffsByCategoryId(int categoryId)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var tariffs = tariffsServices.GetByCategoryId(categoryId);
            return Ok(tariffs);
        }

        [HttpGet("by-version/{tariffVersionId}")]
        public ActionResult GetTariffsByVersionId(int tariffVersionId)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var tariffs = tariffsServices.GetByVersionId(tariffVersionId);
            return Ok(tariffs);
        }

        [HttpGet("{id}")]
        public ActionResult GetTariffsById(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var tariff = tariffsServices.GetbyId(id);
            if (tariff == null) return NotFound("Tariff not found.");
            return Ok(tariff);
        }

        [HttpDelete]
        public ActionResult<bool> DeleteTariffs(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var result = tariffsServices.Delete(id);
            if (result) _cache.InvalidateTariffs();
            return Ok(result);
        }
    }
}
