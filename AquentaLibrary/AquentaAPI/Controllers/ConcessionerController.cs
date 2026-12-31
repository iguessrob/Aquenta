using AquentaLibrary.Models;
using AquentaLibrary.Services;
using Microsoft.AspNetCore.Mvc;

namespace AquentaAPI.Controllers
{
    [Route("api/[controller]")]
    [Route("[controller]")] // Fallback
    [ApiController]
    public class ConcessionerController : ControllerBase
    {
        ConcessionerServices concessionerServices = new ConcessionerServices();

        private static void NormalizeOptionalFields(ConcessionerModel concessioner)
        {
            if (concessioner == null) return;

            concessioner.Address = (concessioner.Address ?? string.Empty).Trim();
            concessioner.ContactNumber = (concessioner.ContactNumber ?? string.Empty).Trim();
            concessioner.EmailAddress = (concessioner.EmailAddress ?? string.Empty).Trim();
        }

        [HttpPost]
        public ActionResult<bool> AddConcessioner(ConcessionerModel concessioner)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            NormalizeOptionalFields(concessioner);
            try
            {
                return Ok(concessionerServices.Add(concessioner));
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
        public ActionResult<bool> UpdateConcessioner(ConcessionerModel concessioner)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            NormalizeOptionalFields(concessioner);
            return Ok(concessionerServices.Update(concessioner));
        }

        [HttpGet]
        public ActionResult GetAllConcessioners()
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var user = concessionerServices.GetAll();
            return Ok(user);
        }

        [HttpGet("active")]
        public ActionResult GetAllActiveConcessioners()
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var user = concessionerServices.GetAllActive();
            return Ok(user);
        }

        [HttpGet("{id}")]
        public ActionResult GetByConcessionerId(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            var requestingUserId = HttpContext.Items["UserId"] as int? ?? 0;

            var concessioner = concessionerServices.GetbyId(id);
            if (concessioner == null)
            {
                return NotFound("Concessioner not found.");
            }

            // IDOR Protection: Non-admin users can only view their own concessioner record
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase) && concessioner.UserId != requestingUserId)
            {
                return StatusCode(403, "You do not have permission to view this record.");
            }

            return Ok(concessioner);
        }

        [HttpDelete]
        public ActionResult<bool> DeleteConcessioner(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            try
            {
                return Ok(concessionerServices.Delete(id));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(ex.Message);
            }
        }

        [HttpGet("active/count")]
        public ActionResult<int> GetTotalActiveConcessioners([FromQuery] string status)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            if (string.IsNullOrWhiteSpace(status))
                return BadRequest("status query parameter is required.");

            var total = concessionerServices.GetTotalActiveConcessioners(status);
            return Ok(total);
        }

        [HttpGet("user/{userId}")]
        public ActionResult GetByUserId(int userId)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            var requestingUserId = HttpContext.Items["UserId"] as int? ?? 0;

            // IDOR Protection: Non-admin users can only look up their own concessioner record
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase) && requestingUserId != userId)
            {
                return StatusCode(403, "You do not have permission to view this record.");
            }

            var concessioner = concessionerServices.GetByUserId(userId);
            if (concessioner == null)
                return NotFound("No concessioner found for this user.");
            return Ok(concessioner);
        }
    }
}
