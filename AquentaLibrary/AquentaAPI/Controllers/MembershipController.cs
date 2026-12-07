using AquentaAPI.Services;
using AquentaLibrary.Models;
using AquentaLibrary.Services;
using Microsoft.AspNetCore.Mvc;

namespace AquentaAPI.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class MembershipController : Controller
    {
        private readonly MembershipServices membershipServices = new MembershipServices();
        private readonly ReferenceCache _cache;

        public MembershipController(ReferenceCache cache)
        {
            _cache = cache;
        }

        [HttpPost]
        public ActionResult<bool> AddMembership(MembershipModel membership)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");
            var result = membershipServices.Add(membership);
            if (result) _cache.InvalidateMemberships();
            return Ok(result);
        }

        [HttpPut]
        public ActionResult<bool> UpdateMembership(MembershipModel membership)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");
            var result = membershipServices.Update(membership);
            if (result) _cache.InvalidateMemberships();
            return Ok(result);
        }

        [HttpGet]
        public ActionResult GetAllMembership()
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var membership = _cache.GetOrCreateMemberships(() => membershipServices.GetAll());
            return Ok(membership);
        }

        [HttpGet("{id}")]
        public ActionResult GetMembershipById(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");

            var membership = membershipServices.GetbyId(id);
            if (membership == null) return NotFound("Membership not found.");
            return Ok(membership);
        }

        [HttpDelete]
        public ActionResult<bool> DeleteMembership(int id)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");
            var result = membershipServices.Delete(id);
            if (result) _cache.InvalidateMemberships();
            return Ok(result);
        }
    }
}
