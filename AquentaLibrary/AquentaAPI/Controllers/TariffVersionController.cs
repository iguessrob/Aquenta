using AquentaAPI.Services;
using AquentaLibrary.Models;
using AquentaLibrary.Services;
using Microsoft.AspNetCore.Mvc;

namespace AquentaAPI.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class TariffVersionController : Controller
    {
        private readonly TariffVersionServices tariffVersionServices = new TariffVersionServices();
        private readonly ReferenceCache _cache;

        public TariffVersionController(ReferenceCache cache)
        {
            _cache = cache;
        }

        [HttpPost("create-current")]
        public ActionResult<int> CreateTariffVersionFromCurrent([FromBody] TariffVersionModel request)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            if (request == null || string.IsNullOrWhiteSpace(request.VersionName))
            {
                return BadRequest("Version name is required.");
            }

            var newId = tariffVersionServices.CreateFromCurrentAndSetActive(request.VersionName.Trim());
            _cache.InvalidateTariffVersions();
            return Ok(newId);
        }

        [HttpPut("rename/{id}")]
        public ActionResult<bool> UpdateTariffVersionName(int id, [FromQuery] string newName)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            if (string.IsNullOrWhiteSpace(newName)) return BadRequest("New name is required.");
            var result = tariffVersionServices.UpdateName(id, newName);
            _cache.InvalidateTariffVersions();
            return Ok(result);
        }

        [HttpGet]
        public ActionResult GetAllTariffVersions()
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var versions = _cache.GetOrCreateTariffVersions(() => tariffVersionServices.GetAll());
            return Ok(versions);
        }

        [HttpGet("active")]
        public ActionResult GetActiveTariffVersion()
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var version = _cache.GetOrCreateActiveTariffVersion(() => tariffVersionServices.GetActiveVersion());
            return Ok(version);
        }

        [HttpGet("{id}")]
        public ActionResult GetTariffVersionById(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var version = tariffVersionServices.GetById(id);
            if (version == null) return NotFound("Tariff version not found.");
            return Ok(version);
        }

        [HttpDelete("{id}")]
        public ActionResult<bool> DeleteTariffVersion(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var result = tariffVersionServices.Delete(id);
            _cache.InvalidateTariffVersions();
            return Ok(result);
        }

        [HttpPost("set-active/{id}")]
        public ActionResult<bool> SetActive(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var result = tariffVersionServices.SetActive(id);
            _cache.InvalidateTariffVersions();
            return Ok(result);
        }
    }
}