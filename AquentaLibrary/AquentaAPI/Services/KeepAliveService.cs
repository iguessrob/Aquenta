using System;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace AquentaAPI.Services
{
    public class KeepAliveService : BackgroundService
    {
        private readonly ILogger<KeepAliveService> _logger;
        private readonly HttpClient _httpClient;
        private readonly TimeSpan _pingInterval = TimeSpan.FromMinutes(10);
        private readonly string _pingUrl;

        public KeepAliveService(ILogger<KeepAliveService> logger, IHttpClientFactory httpClientFactory)
        {
            _logger = logger;
            _httpClient = httpClientFactory.CreateClient("KeepAliveClient");
            _pingUrl = ResolvePingUrl();
        }

        private static string ResolvePingUrl()
        {
            var customUrl = Environment.GetEnvironmentVariable("KEEPALIVE_URL");
            if (!string.IsNullOrWhiteSpace(customUrl))
            {
                return customUrl.Trim();
            }

            var renderUrl = Environment.GetEnvironmentVariable("RENDER_EXTERNAL_URL");
            if (!string.IsNullOrWhiteSpace(renderUrl))
            {
                return $"{renderUrl.Trim().TrimEnd('/')}/health";
            }

            var websiteHostname = Environment.GetEnvironmentVariable("WEBSITE_HOSTNAME");
            if (!string.IsNullOrWhiteSpace(websiteHostname))
            {
                return $"https://{websiteHostname.Trim()}/health";
            }

            var port = Environment.GetEnvironmentVariable("PORT");
            if (!string.IsNullOrWhiteSpace(port))
            {
                return $"http://127.0.0.1:{port.Trim()}/health";
            }

            return "http://localhost:5024/health";
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation($"KeepAliveService started. Pinging {_pingUrl} every {_pingInterval.TotalMinutes} minutes.");

            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);

            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    _logger.LogInformation($"[KeepAlive] Sending ping to {_pingUrl} at {DateTimeOffset.Now}");

                    var response = await _httpClient.GetAsync(_pingUrl, stoppingToken);

                    if (response.IsSuccessStatusCode)
                    {
                        _logger.LogInformation($"[KeepAlive] Ping successful. Status: {response.StatusCode}");
                    }
                    else
                    {
                        _logger.LogWarning($"[KeepAlive] Ping failed. Status: {response.StatusCode}");
                    }
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    _logger.LogError($"[KeepAlive] Error during ping: {ex.Message}");
                }

                await Task.Delay(_pingInterval, stoppingToken);
            }
        }
    }
}
