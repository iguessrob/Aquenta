using System;
using System.Collections.Generic;
using System.Linq;
using AquentaLibrary.Models;
using Microsoft.Extensions.Caching.Memory;

namespace AquentaAPI.Services
{
    public sealed class ReferenceCache
    {
        private static readonly TimeSpan LongTtl = TimeSpan.FromMinutes(10);
        private static readonly TimeSpan ShortTtl = TimeSpan.FromMinutes(5);

        private const string LandingPageHomeKey = "ref:landingpage:home";
        private const string DistrictsKey = "ref:districts:all";
        private const string CategoriesKey = "ref:categories:all";
        private const string MembershipsKey = "ref:memberships:all";
        private const string TariffVersionsAllKey = "ref:tariffversions:all";
        private const string TariffVersionsActiveKey = "ref:tariffversions:active";
        private const string TariffsAllKey = "ref:tariffs:all";
        private const string TariffsActiveKey = "ref:tariffs:active";

        private readonly IMemoryCache _cache;

        public ReferenceCache(IMemoryCache cache)
        {
            _cache = cache;
        }

        public LandingPageHomeResponse GetOrCreateLandingPageHome(Func<LandingPageHomeResponse> factory)
            => GetOrCreate(LandingPageHomeKey, LongTtl, factory);

        public void InvalidateLandingPageHome()
            => _cache.Remove(LandingPageHomeKey);

        public IReadOnlyList<DistrictModel> GetOrCreateDistricts(Func<IEnumerable<DistrictModel>> factory)
            => GetOrCreateList(DistrictsKey, LongTtl, factory);

        public void InvalidateDistricts()
            => _cache.Remove(DistrictsKey);

        public IReadOnlyList<CategoryModel> GetOrCreateCategories(Func<IEnumerable<CategoryModel>> factory)
            => GetOrCreateList(CategoriesKey, LongTtl, factory);

        public void InvalidateCategories()
            => _cache.Remove(CategoriesKey);

        public IReadOnlyList<MembershipModel> GetOrCreateMemberships(Func<IEnumerable<MembershipModel>> factory)
            => GetOrCreateList(MembershipsKey, LongTtl, factory);

        public void InvalidateMemberships()
            => _cache.Remove(MembershipsKey);

        public IReadOnlyList<TariffVersionModel> GetOrCreateTariffVersions(Func<IEnumerable<TariffVersionModel>> factory)
            => GetOrCreateList(TariffVersionsAllKey, ShortTtl, factory);

        public TariffVersionModel? GetOrCreateActiveTariffVersion(Func<TariffVersionModel?> factory)
            => GetOrCreate(TariffVersionsActiveKey, ShortTtl, factory);

        public void InvalidateTariffVersions()
        {
            _cache.Remove(TariffVersionsAllKey);
            _cache.Remove(TariffVersionsActiveKey);
            InvalidateTariffs();
        }

        public IReadOnlyList<TariffsModel> GetOrCreateTariffs(Func<IEnumerable<TariffsModel>> factory)
            => GetOrCreateList(TariffsAllKey, ShortTtl, factory);

        public IReadOnlyList<TariffsModel> GetOrCreateActiveTariffs(Func<IEnumerable<TariffsModel>> factory)
            => GetOrCreateList(TariffsActiveKey, ShortTtl, factory);

        public void InvalidateTariffs()
        {
            _cache.Remove(TariffsAllKey);
            _cache.Remove(TariffsActiveKey);
        }

        private IReadOnlyList<T> GetOrCreateList<T>(string key, TimeSpan ttl, Func<IEnumerable<T>> factory)
            => GetOrCreate<IReadOnlyList<T>>(key, ttl, () => (factory() ?? Enumerable.Empty<T>()).ToList().AsReadOnly());

        private T GetOrCreate<T>(string key, TimeSpan ttl, Func<T> factory)
        {
            if (_cache.TryGetValue(key, out T? cached))
            {
                return cached!;
            }

            var value = factory();
            _cache.Set(key, value, ttl);
            return value;
        }

        public sealed record LandingPageHomeResponse(
            LandingPageSettingsModel? Settings,
            IReadOnlyList<LandingPageFaqModel> Faqs);
    }
}
