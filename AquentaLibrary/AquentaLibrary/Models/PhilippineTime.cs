using System;

namespace AquentaLibrary.Models
{
    /// <summary>
    /// The server runs on UTC; months and due dates follow the coop's own clock (UTC+8, no daylight saving).
    /// </summary>
    public static class PhilippineTime
    {
        public static DateTime Now => DateTime.SpecifyKind(DateTime.UtcNow.AddHours(8), DateTimeKind.Unspecified);
    }
}
