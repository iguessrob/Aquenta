using Microsoft.AspNetCore.Mvc;
using AquentaLibrary.Services;
using System;
using System.Collections.Generic;

namespace AquentaAPI.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Route("[controller]")] // Fallback in case /api is stripped
    public class ReportController : ControllerBase
    {
        private readonly ReportServices _reportServices = new ReportServices(new AquentaLibrary.Repositories.ReportRepository());

        /// <summary>
        /// Helper: checks if the requesting user is Admin. Returns null if authorized, or an UnauthorizedResult if not.
        /// </summary>
        private ActionResult? RequireAdmin()
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            if (!string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase)) return Unauthorized("Administrative privileges required.");
            return null;
        }

        // ==================== DASHBOARD ENDPOINTS ====================

        /// <summary>
        /// Get complete dashboard summary with all key metrics
        /// GET: /api/report/dashboard
        /// </summary>
        [HttpGet("dashboard")]
        public ActionResult GetDashboardSummary()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var summary = _reportServices.GetDashboardSummary();
                return Ok(summary);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get total active concessioners
        /// GET: /api/report/active-concessioners?status=Active
        /// </summary>
        [HttpGet("active-concessioners")]
        public ActionResult<int> GetTotalActiveConcessioners(string status = "Active")
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var total = _reportServices.GetTotalActiveConcessioners(status);
                return Ok(total);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get total concessioners count
        /// GET: /api/report/total-concessioners
        /// </summary>
        [HttpGet("total-concessioners")]
        public ActionResult<int> GetTotalConcessioners()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var total = _reportServices.GetTotalConcessioners();
                return Ok(total);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get monthly water consumption
        /// GET: /api/report/water-consumption?startDate=2026-03-01&endDate=2026-04-01
        /// </summary>
        [HttpGet("water-consumption")]
        public ActionResult<int> GetMonthlyWaterConsumption(DateTime startDate, DateTime endDate)
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var consumption = _reportServices.GetMonthlyWaterConsumption(startDate, endDate);
                return Ok(consumption);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get pending collections (unpaid bills amount)
        /// GET: /api/report/pending-collections
        /// </summary>
        [HttpGet("pending-collections")]
        public ActionResult GetPendingCollections()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var pending = _reportServices.GetPendingCollections();
                return Ok(pending);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get latest month pending collections
        /// GET: /api/report/latest-month-pending-collections
        /// </summary>
        [HttpGet("latest-month-pending-collections")]
        public ActionResult<decimal> GetLatestMonthPendingCollections()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var pending = _reportServices.GetLatestMonthPendingCollections();
                return Ok(pending);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get total monthly account receivable
        /// GET: /api/report/total-monthly-account-receivable
        /// </summary>
        [HttpGet("total-monthly-account-receivable")]
        public ActionResult<decimal> GetTotalMonthlyAccountReceivable()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var total = _reportServices.GetTotalMonthlyAccountReceivable();
                return Ok(total);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get total monthly collection
        /// GET: /api/report/total-monthly-collection
        /// </summary>
        [HttpGet("total-monthly-collection")]
        public ActionResult<decimal> GetTotalMonthlyCollection()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var total = _reportServices.GetTotalMonthlyCollection();
                return Ok(total);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get total annual account receivable
        /// GET: /api/report/total-annual-account-receivable
        /// </summary>
        [HttpGet("total-annual-account-receivable")]
        public ActionResult<decimal> GetTotalAnnualAccountReceivable()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var total = _reportServices.GetTotalAnnualAccountReceivable();
                return Ok(total);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get unpaid bills summary
        /// GET: /api/report/unpaid-summary
        /// </summary>
        [HttpGet("unpaid-summary")]
        public ActionResult<dynamic> GetUnpaidBillsSummary()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var summary = _reportServices.GetUnpaidBillsSummary();
                return Ok(summary);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get overdue bills summary
        /// GET: /api/report/overdue-summary
        /// </summary>
        [HttpGet("overdue-summary")]
        public ActionResult<dynamic> GetOverdueBillsSummary()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var summary = _reportServices.GetOverdueBillsSummary();
                return Ok(summary);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get billing progress by district for a specific period.
        /// GET: /api/report/billing-progress-by-zone?periodId=3
        /// </summary>
        [HttpGet("billing-progress-by-zone")]
        public ActionResult<IEnumerable<dynamic>> GetBillingProgressByZone(int periodId)
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                if (periodId <= 0)
                {
                    return BadRequest(new { message = "periodId must be greater than 0." });
                }

                var progress = _reportServices.GetBillingProgressByZone(periodId);
                return Ok(progress);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get arrear summary for unpaid and overdue balances (including current month).
        /// GET: /api/report/arrear-summary
        /// </summary>
        [HttpGet("arrear-summary")]
        public ActionResult<IEnumerable<dynamic>> GetArrearSummaryReport()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var arrears = _reportServices.GetArrearSummaryReport();
                return Ok(arrears);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        // ==================== NEW REFACTORED REPORTS (V3) ====================

        /// <summary>
        /// Get total overdue amount and count (V3 View-backed)
        /// GET: /api/report/overdue-total
        /// </summary>
        [HttpGet("overdue-total")]
        public ActionResult GetTotalOverdueAmount()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var total = _reportServices.GetTotalOverdueAmount();
                return Ok(total);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get total billing by period
        /// GET: /api/report/billing-by-period/3
        /// </summary>
        [HttpGet("billing-by-period/{periodId}")]
        public ActionResult<dynamic> GetTotalBillingByPeriod(int periodId)
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var billing = _reportServices.GetTotalBillingByPeriod(periodId);
                return Ok(billing);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get total payment collections in date range
        /// GET: /api/report/payment-collections?startDate=2026-01-01&endDate=2026-12-31
        /// </summary>
        [HttpGet("payment-collections")]
        public ActionResult<dynamic> GetTotalPaymentCollections(DateTime startDate, DateTime endDate)
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var collections = _reportServices.GetTotalPaymentCollections(startDate, endDate);
                return Ok(collections);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        // ==================== ADVANCED REPORT ENDPOINTS ====================

        /// <summary>
        /// Get monthly water consumption report for specific year
        /// Purpose: Shows consumption across all months
        /// GET: /api/report/consumption/{year}
        /// </summary>
        [HttpGet("consumption/{year}")]
        public ActionResult<IEnumerable<dynamic>> GetMonthlyConsumptionReport(int year)
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var consumption = _reportServices.GetMonthlyConsumptionReport(year);
                return Ok(consumption);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get monthly water loss report for specific year.
        /// WaterLoss = MotherMeterConsumption - ConcessionerConsumption
        /// GET: /api/report/consumption-water-loss/{year}
        /// </summary>
        [HttpGet("consumption-water-loss/{year}")]
        public ActionResult<IEnumerable<dynamic>> GetMonthlyWaterLossReport(int year)
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var report = _reportServices.GetMonthlyWaterLossReport(year);
                return Ok(report);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get latest-month water distribution summary for dashboard cards.
        /// Includes MotherMeterConsumption, ConcessionerConsumption, UnaccountedWater.
        /// GET: /api/report/latest-month-water-distribution
        /// </summary>
        [HttpGet("latest-month-water-distribution")]
        public ActionResult<dynamic> GetLatestMonthWaterDistributionSummary()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var summary = _reportServices.GetLatestMonthWaterDistributionSummary();
                return Ok(summary);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get latest billing period selector using PeriodEnd basis.
        /// GET: /api/report/latest-period-selector
        /// </summary>
        [HttpGet("latest-period-selector")]
        public ActionResult<dynamic> GetLatestPeriodSelector()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var selector = _reportServices.GetLatestPeriodSelector();
                return Ok(selector);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get district consumption summary (identifies highest water usage districts)
        /// GET: /api/report/district-consumption
        /// </summary>
        [HttpGet("district-consumption")]
        public ActionResult<IEnumerable<dynamic>> GetDistrictConsumptionSummary()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var districts = _reportServices.GetDistrictConsumptionSummary();
                return Ok(districts);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get comprehensive billing with payment summary
        /// GET: /api/report/billing-summary
        /// </summary>
        [HttpGet("billing-summary")]
        public ActionResult<IEnumerable<dynamic>> GetBillingWithPaymentSummary()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var billing = _reportServices.GetBillingWithPaymentSummary();
                return Ok(billing);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get active customers with debt and water usage
        /// GET: /api/report/active-customers-debt
        /// </summary>
        [HttpGet("active-customers-debt")]
        public ActionResult<IEnumerable<dynamic>> GetActiveCustomerDebtAndUsageSummary()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var customers = _reportServices.GetActiveCustomerDebtAndUsageSummary();
                return Ok(customers);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get delinquent customers report
        /// GET: /api/report/delinquent-customers
        /// </summary>
        [HttpGet("delinquent-customers")]
        public ActionResult GetDelinquentCustomersReport()
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var delinquent = _reportServices.GetDelinquentCustomersReport();
                return Ok(delinquent);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get collection performance by admin/collector
        /// GET: /api/report/collection-performance?startDate=2026-01-01&endDate=2026-12-31
        /// </summary>
        [HttpGet("collection-performance")]
        public ActionResult<IEnumerable<dynamic>> GetCollectionPerformanceSummary(DateTime startDate, DateTime endDate)
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var performance = _reportServices.GetCollectionPerformanceSummary(startDate, endDate);
                return Ok(performance);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get monthly revenue report for specific year
        /// GET: /api/report/revenue/2026
        /// </summary>
        [HttpGet("revenue/{year}")]
        public ActionResult<IEnumerable<dynamic>> GetMonthlyRevenueReport(int year)
        {
            var authResult = RequireAdmin();
            if (authResult != null) return authResult;

            try
            {
                var revenue = _reportServices.GetMonthlyRevenueReport(year);
                return Ok(revenue);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }

        /// <summary>
        /// Get customer account detail report
        /// GET: /api/report/customer-detail/5
        /// </summary>
        [HttpGet("customer-detail/{concessionerId}")]
        public ActionResult<dynamic> GetCustomerAccountDetailReport(int concessionerId)
        {
            var role = HttpContext.Items["UserRole"]?.ToString();
            var requestingUserId = HttpContext.Items["UserId"] as int? ?? 0;

            if (string.Equals(role, "Admin", StringComparison.OrdinalIgnoreCase))
            {
                // Admin can view any customer detail
            }
            else
            {
                // IDOR Protection: Concessioner can only view their own detail report
                var concessionerServices = new ConcessionerServices();
                var concessioner = concessionerServices.GetbyId(concessionerId);
                if (concessioner == null || concessioner.UserId != requestingUserId)
                {
                    return StatusCode(403, "You do not have permission to view this report.");
                }
            }

            try
            {
                var detail = _reportServices.GetCustomerAccountDetailReport(concessionerId);
                if (detail == null)
                {
                    return NotFound(new { message = "Customer not found" });
                }
                return Ok(detail);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "Something went wrong. Please try again." });
            }
        }
    }
}
