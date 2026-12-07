using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using Npgsql;

namespace AquentaLibrary.Repositories
{
    public static class SqlConnectionResolver
    {
        private const string LocalDevFallback = "Host=localhost;Port=5432;Database=aquenta;Username=postgres;Password=postgres";

        private static string? _cachedConnectionString;
        private static readonly object _lock = new object();

        static SqlConnectionResolver()
        {
            // Allow DateTime values of any Kind (Utc, Local, Unspecified) with PostgreSQL TIMESTAMP columns.
            AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);
        }

        public static string GetWorkingConnectionString()
        {
            if (_cachedConnectionString != null) return _cachedConnectionString;

            lock (_lock)
            {
                if (_cachedConnectionString != null) return _cachedConnectionString;

                // Do not cache failures so transient DB startup races can recover on retry.
                _cachedConnectionString = ResolveConnectionString();
                return _cachedConnectionString;
            }
        }

        private static string ResolveConnectionString()
        {
            var candidates = new List<string>();

            TryAddCandidate(candidates, Environment.GetEnvironmentVariable("DATABASE_URL"));
            TryAddCandidate(candidates, Environment.GetEnvironmentVariable("AQUENTA_DB_CONNECTION"));
            TryAddCandidate(candidates, Environment.GetEnvironmentVariable("AQUENTA_SQL_CONNECTION"));

            if (candidates.Count == 0)
            {
                candidates.Add(NormalizeConnectionString(LocalDevFallback));
            }

            if (candidates.Count == 1)
            {
                return candidates[0];
            }

            Exception? lastError = null;

            foreach (var connectionString in candidates)
            {
                try
                {
                    using var connection = new NpgsqlConnection(connectionString);
                    connection.Open();

                    using var command = new NpgsqlCommand("SELECT 1", connection);
                    command.ExecuteScalar();

                    return connectionString;
                }
                catch (Exception ex)
                {
                    lastError = ex;
                }
            }

            var detailMessage = lastError != null ? $". Last Error: {lastError.Message}" : string.Empty;
            throw new InvalidOperationException(
                $"Unable to connect to PostgreSQL. Set DATABASE_URL, AQUENTA_DB_CONNECTION, or AQUENTA_SQL_CONNECTION to a valid PostgreSQL connection string or URI{detailMessage}",
                lastError);
        }

        private static void TryAddCandidate(List<string> candidates, string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return;

            var trimmed = raw.Trim();

            // Skip leftover SQL Server LocalDB/SQLEXPRESS strings if present in old launch profiles.
            if (trimmed.Contains("MSSQLLocalDB", StringComparison.OrdinalIgnoreCase) ||
                trimmed.Contains("SQLEXPRESS", StringComparison.OrdinalIgnoreCase) ||
                trimmed.Contains("Trusted_Connection=", StringComparison.OrdinalIgnoreCase))
            {
                return;
            }

            candidates.Add(NormalizeConnectionString(trimmed));
        }

        public static string NormalizeConnectionString(string raw)
        {
            var trimmed = raw.Trim();

            if (trimmed.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) ||
                trimmed.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
            {
                return BuildFromUri(trimmed);
            }

            var builder = new NpgsqlConnectionStringBuilder(trimmed);
            bool sslModeSpecified = Regex.IsMatch(trimmed, @"(^|;)\s*ssl\s*mode\s*=", RegexOptions.IgnoreCase);
            bool isPgBouncer = Regex.IsMatch(trimmed, @"(^|;)\s*pgbouncer\s*=\s*true", RegexOptions.IgnoreCase);

            ApplyEnvironmentRules(builder, sslModeSpecified, isPgBouncer);
            return builder.ConnectionString;
        }

        private static string BuildFromUri(string uriString)
        {
            if (!Uri.TryCreate(uriString, UriKind.Absolute, out var uri))
            {
                throw new ArgumentException("Invalid PostgreSQL connection URI.");
            }

            var builder = new NpgsqlConnectionStringBuilder
            {
                Host = uri.Host,
                Port = uri.Port > 0 ? uri.Port : 5432
            };

            var dbPath = uri.AbsolutePath.TrimStart('/');
            builder.Database = string.IsNullOrWhiteSpace(dbPath) ? "postgres" : Uri.UnescapeDataString(dbPath);

            if (!string.IsNullOrEmpty(uri.UserInfo))
            {
                var colonIdx = uri.UserInfo.IndexOf(':');
                if (colonIdx >= 0)
                {
                    builder.Username = Uri.UnescapeDataString(uri.UserInfo[..colonIdx]);
                    builder.Password = Uri.UnescapeDataString(uri.UserInfo[(colonIdx + 1)..]);
                }
                else
                {
                    builder.Username = Uri.UnescapeDataString(uri.UserInfo);
                }
            }

            bool sslModeSpecified = false;
            bool isPgBouncer = false;

            if (!string.IsNullOrEmpty(uri.Query))
            {
                var query = uri.Query.TrimStart('?');
                foreach (var pair in query.Split('&', StringSplitOptions.RemoveEmptyEntries))
                {
                    var eqIdx = pair.IndexOf('=');
                    var key = Uri.UnescapeDataString(eqIdx >= 0 ? pair[..eqIdx] : pair).Trim().ToLowerInvariant();
                    var val = eqIdx >= 0 ? Uri.UnescapeDataString(pair[(eqIdx + 1)..]).Trim() : string.Empty;

                    switch (key)
                    {
                        case "sslmode":
                            if (TryParseSslMode(val, out var sslMode))
                            {
                                builder.SslMode = sslMode;
                                sslModeSpecified = true;
                            }
                            break;
                        case "channel_binding":
                            if (TryParseChannelBinding(val, out var channelBinding))
                            {
                                builder.ChannelBinding = channelBinding;
                            }
                            break;
                        case "pgbouncer":
                            if (string.Equals(val, "true", StringComparison.OrdinalIgnoreCase) || val == "1")
                            {
                                isPgBouncer = true;
                            }
                            break;
                        case "pooling":
                            if (bool.TryParse(val, out var pooling))
                            {
                                builder.Pooling = pooling;
                            }
                            break;
                        case "timeout":
                            if (int.TryParse(val, out var timeout))
                            {
                                builder.Timeout = timeout;
                            }
                            break;
                        case "command_timeout":
                            if (int.TryParse(val, out var cmdTimeout))
                            {
                                builder.CommandTimeout = cmdTimeout;
                            }
                            break;
                        case "max_pool_size":
                            if (int.TryParse(val, out var maxPool))
                            {
                                builder.MaxPoolSize = maxPool;
                            }
                            break;
                        case "min_pool_size":
                            if (int.TryParse(val, out var minPool))
                            {
                                builder.MinPoolSize = minPool;
                            }
                            break;
                        case "connection_idle_lifetime":
                            if (int.TryParse(val, out var idleLifetime))
                            {
                                builder.ConnectionIdleLifetime = idleLifetime;
                            }
                            break;
                        case "connection_pruning_interval":
                            if (int.TryParse(val, out var pruningInterval))
                            {
                                builder.ConnectionPruningInterval = pruningInterval;
                            }
                            break;
                        case "application_name":
                            if (!string.IsNullOrEmpty(val))
                            {
                                builder.ApplicationName = val;
                            }
                            break;
                    }
                }
            }

            ApplyEnvironmentRules(builder, sslModeSpecified, isPgBouncer);
            return builder.ConnectionString;
        }

        private static void ApplyEnvironmentRules(NpgsqlConnectionStringBuilder builder, bool sslModeSpecified, bool isPgBouncer)
        {
            if (!sslModeSpecified && !IsLocalHost(builder.Host))
            {
                builder.SslMode = SslMode.Require;
            }

            bool isSupabasePooler =
                builder.Port == 6543 ||
                (!string.IsNullOrWhiteSpace(builder.Host) &&
                 builder.Host.Contains("pooler.supabase.com", StringComparison.OrdinalIgnoreCase));

            if (isPgBouncer || isSupabasePooler)
            {
                builder.MaxAutoPrepare = 0;
                builder.NoResetOnClose = true;
            }

            ApplyPoolingDefaults(builder);
        }

        private static void ApplyPoolingDefaults(NpgsqlConnectionStringBuilder builder)
        {
            var explicitKeys = new HashSet<string>(builder.Keys.Cast<string>(), StringComparer.OrdinalIgnoreCase);

            if (!explicitKeys.Contains("Minimum Pool Size"))
            {
                builder.MinPoolSize = 0;
            }

            if (!explicitKeys.Contains("Maximum Pool Size"))
            {
                builder.MaxPoolSize = Math.Max(10, builder.MinPoolSize);
            }

            if (!explicitKeys.Contains("Connection Idle Lifetime"))
            {
                builder.ConnectionIdleLifetime = 60;
            }

            if (!explicitKeys.Contains("Connection Pruning Interval"))
            {
                builder.ConnectionPruningInterval = 10;
            }

            if (!explicitKeys.Contains("Timeout"))
            {
                builder.Timeout = 30;
            }
        }

        private static bool IsLocalHost(string? host)
        {
            if (string.IsNullOrWhiteSpace(host)) return false;
            var h = host.Trim().ToLowerInvariant();
            return h == "localhost" || h == "127.0.0.1" || h == "::1";
        }

        private static bool TryParseSslMode(string val, out SslMode mode)
        {
            switch (val.Trim().ToLowerInvariant())
            {
                case "disable": mode = SslMode.Disable; return true;
                case "allow": mode = SslMode.Allow; return true;
                case "prefer": mode = SslMode.Prefer; return true;
                case "require": mode = SslMode.Require; return true;
                case "verify-ca":
                case "verifyca": mode = SslMode.VerifyCA; return true;
                case "verify-full":
                case "verifyfull": mode = SslMode.VerifyFull; return true;
                default: mode = SslMode.Prefer; return false;
            }
        }

        private static bool TryParseChannelBinding(string val, out ChannelBinding binding)
        {
            switch (val.Trim().ToLowerInvariant())
            {
                case "disable": binding = ChannelBinding.Disable; return true;
                case "prefer": binding = ChannelBinding.Prefer; return true;
                case "require": binding = ChannelBinding.Require; return true;
                default: binding = ChannelBinding.Prefer; return false;
            }
        }
    }
}
