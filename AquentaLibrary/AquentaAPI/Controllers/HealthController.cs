using System;
using AquentaLibrary.Repositories;
using Microsoft.AspNetCore.Mvc;
using Npgsql;

namespace AquentaAPI.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Route("[controller]")]
    public class HealthController : ControllerBase
    {
        [HttpGet]
        public IActionResult Get()
        {
            return Ok(new
            {
                Status = "Healthy",
                Timestamp = DateTime.UtcNow
            });
        }

        [HttpGet("db")]
        public IActionResult GetDb()
        {
            try
            {
                var connectionString = SqlConnectionResolver.GetWorkingConnectionString();
                using var conn = new NpgsqlConnection(connectionString);
                conn.Open();
                using var cmd = new NpgsqlCommand("SELECT 1", conn);
                cmd.ExecuteScalar();

                var builder = new NpgsqlConnectionStringBuilder(connectionString);
                var displayInfo = $"Host={builder.Host};Port={builder.Port};Database={builder.Database}";

                return Ok(new
                {
                    Status = "Healthy",
                    Database = "Connected",
                    Info = displayInfo,
                    Timestamp = DateTime.UtcNow
                });
            }
            catch (Exception ex)
            {
                var message = ex.Message;
                if (ex.InnerException != null)
                {
                    message += " Details: " + ex.InnerException.Message;
                }
                return Problem(detail: message, title: "Database Connection Failed");
            }
        }
    }
}
