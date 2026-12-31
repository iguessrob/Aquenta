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

                return Ok(new
                {
                    Status = "Healthy",
                    Database = "Connected",
                    Timestamp = DateTime.UtcNow
                });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return Problem(title: "Database Connection Failed");
            }
        }
    }
}
