using AquentaLibrary.Models;
using AquentaLibrary.Services;

AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);

var builder = WebApplication.CreateBuilder(args);

// Respect PORT env var (e.g., Render sets PORT=10000) unless ASPNETCORE_URLS is explicitly provided.
var portEnv = Environment.GetEnvironmentVariable("PORT");
var aspnetUrls = Environment.GetEnvironmentVariable("ASPNETCORE_URLS");
if (!string.IsNullOrWhiteSpace(portEnv) && string.IsNullOrWhiteSpace(aspnetUrls))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{portEnv.Trim()}");
}

// Parse additional allowed CORS origins from CORS_ALLOWED_ORIGINS (comma-separated).
var extraCorsOrigins = (Environment.GetEnvironmentVariable("CORS_ALLOWED_ORIGINS") ?? string.Empty)
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
    .Select(o => o.TrimEnd('/'))
    .Where(o => !string.IsNullOrWhiteSpace(o))
    .ToHashSet(StringComparer.OrdinalIgnoreCase);

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        if (builder.Environment.IsDevelopment())
        {
            policy.SetIsOriginAllowed(origin =>
                {
                    if (string.IsNullOrWhiteSpace(origin) || origin == "null") return true;
                    var normalized = origin.Trim().TrimEnd('/');
                    return normalized.Contains("localhost", StringComparison.OrdinalIgnoreCase) ||
                           normalized.Contains("127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
                           extraCorsOrigins.Contains(normalized);
                })
                .AllowAnyHeader()
                .AllowAnyMethod();
        }
        else
        {
            policy.SetIsOriginAllowed(origin =>
                {
                    if (string.IsNullOrWhiteSpace(origin)) return false;
                    var normalized = origin.Trim().TrimEnd('/');
                    return normalized.Equals("https://www.aquenta-coop.com", StringComparison.OrdinalIgnoreCase) ||
                           normalized.Equals("https://aquenta-coop.com", StringComparison.OrdinalIgnoreCase) ||
                           normalized.EndsWith(".azurestaticapps.net", StringComparison.OrdinalIgnoreCase) ||
                           extraCorsOrigins.Contains(normalized);
                })
                .AllowAnyHeader()
                .AllowAnyMethod();
        }
    });
});

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddMemoryCache();
builder.Services.AddSingleton<AquentaAPI.Services.ReferenceCache>();
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
});
builder.Services.AddScoped<EmailService>();

if (string.Equals(Environment.GetEnvironmentVariable("ENABLE_KEEPALIVE")?.Trim(), "true", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddHttpClient("KeepAliveClient");
    builder.Services.AddHostedService<AquentaAPI.Services.KeepAliveService>();
}

var app = builder.Build();

// SECURITY: Add cache control and hardening headers
app.Use(async (context, next) =>
{
    var path = context.Request.Path.Value ?? string.Empty;
    var isPublicLandingHomeGet =
        HttpMethods.IsGet(context.Request.Method) &&
        string.Equals(path.TrimEnd('/'), "/api/landingpage/home", StringComparison.OrdinalIgnoreCase);

    if (isPublicLandingHomeGet)
    {
        context.Response.Headers["Cache-Control"] = "public, max-age=300, stale-while-revalidate=600";
    }
    else
    {
        context.Response.Headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0, proxy-revalidate";
        context.Response.Headers["Pragma"] = "no-cache";
        context.Response.Headers["Expires"] = "0";
    }

    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains; preload";
    context.Response.Headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://fonts.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://maps.gstatic.com https://*.googleapis.com; frame-src https://www.google.com; connect-src 'self' https://aquenta.onrender.com;";
    context.Response.Headers["Referrer-Policy"] = "same-origin";
    context.Response.Headers["X-Robots-Tag"] = "noindex, nofollow";
    context.Response.Headers["X-XSS-Protection"] = "1; mode=block";

    await next();
});

app.UseCors("AllowFrontend");

// Only redirect HTTP -> HTTPS when directly bound to an HTTPS endpoint (not behind Render/Docker reverse proxy).
var urls = Environment.GetEnvironmentVariable("ASPNETCORE_URLS") ?? string.Empty;
var runningInContainer = string.Equals(Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER"), "true", StringComparison.OrdinalIgnoreCase);
var hasPortEnv = !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("PORT"));
var hasRenderEnv = !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("RENDER"));
if (!runningInContainer && !hasPortEnv && !hasRenderEnv && urls.Contains("https://", StringComparison.OrdinalIgnoreCase))
{
    app.UseHttpsRedirection();
}

app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "Aquenta API v1");
});

// JWT / Session Token Authentication Middleware
app.Use(async (context, next) =>
{
    var path = context.Request.Path.Value?.ToLower() ?? "";
    var method = context.Request.Method.ToUpper();

    var isPublicEndpoint =
        path.StartsWith("/api/user/login", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/api/user/forgot-password", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/api/user/reset-password", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/api/contact", StringComparison.OrdinalIgnoreCase) ||
        (path.StartsWith("/api/landingpage/home", StringComparison.OrdinalIgnoreCase) && method == "GET") ||
        path.StartsWith("/health", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/api/health", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/swagger", StringComparison.OrdinalIgnoreCase);

    if (isPublicEndpoint)
    {
        await next();
        return;
    }

    var authHeader = context.Request.Headers["Authorization"].ToString();
    if (string.IsNullOrEmpty(authHeader) || !authHeader.StartsWith("Bearer "))
    {
        context.Response.StatusCode = 401;
        await context.Response.WriteAsync("Unauthorized: No token provided.");
        return;
    }

    var token = authHeader.Substring("Bearer ".Length).Trim();
    var tokenService = new TokenService();
    var (userId, role, isValid) = tokenService.ValidateToken(token);

    if (!isValid)
    {
        context.Response.StatusCode = 401;
        await context.Response.WriteAsync("Unauthorized: Invalid or expired token.");
        return;
    }

    context.Items["UserId"] = userId;
    context.Items["UserRole"] = role;

    await next();
});

if (app.Environment.IsDevelopment())
{
    app.UseDeveloperExceptionPage();
}
else
{
    app.UseExceptionHandler("/error");
}

app.UseResponseCompression();
app.UseRouting();
app.UseAuthorization();

app.MapControllers();
app.MapControllerRoute(
    name: "default",
    pattern: "{controller=Home}/{action=Index}/{id?}");

app.Run();
