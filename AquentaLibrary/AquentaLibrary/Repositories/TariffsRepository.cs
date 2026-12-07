using System;
using System.Collections.Generic;
using AquentaLibrary.Models;
using Dapper;

namespace AquentaLibrary.Repositories
{
    public class TariffsRepository : GenericRepository<TariffsModel>
    {
        public IEnumerable<TariffsModel> GetAllTariffs()
        {
            const string sql = @"
                SELECT rateid, categoryid, tariffversionid, cubicmeter, amount
                FROM tbl_tariffrate
                ORDER BY tariffversionid, categoryid, cubicmeter;";
            using var conn = CreateConnection();
            return conn.Query<TariffsModel>(sql);
        }

        public TariffsModel GetTariffsById(int id)
        {
            const string sql = @"
                SELECT rateid, categoryid, tariffversionid, cubicmeter, amount
                FROM tbl_tariffrate
                WHERE rateid = @RateId;";
            using var conn = CreateConnection();
            return conn.QueryFirstOrDefault<TariffsModel>(sql, new { RateId = id });
        }

        public IEnumerable<TariffsModel> GetTariffsByCategoryId(int categoryId)
        {
            const string sql = @"
                SELECT rateid, categoryid, tariffversionid, cubicmeter, amount
                FROM tbl_tariffrate
                WHERE categoryid = @CategoryId
                ORDER BY tariffversionid, cubicmeter;";
            using var conn = CreateConnection();
            return conn.Query<TariffsModel>(sql, new { CategoryId = categoryId });
        }

        public IEnumerable<TariffsModel> GetTariffsByVersionId(int tariffVersionId)
        {
            const string sql = @"
                SELECT rateid, categoryid, tariffversionid, cubicmeter, amount
                FROM tbl_tariffrate
                WHERE tariffversionid = @TariffVersionId
                ORDER BY categoryid, cubicmeter;";
            using var conn = CreateConnection();
            return conn.Query<TariffsModel>(sql, new { TariffVersionId = tariffVersionId });
        }

        public IEnumerable<TariffsModel> GetActiveTariffRates()
        {
            const string sql = @"
                SELECT rateid, categoryid, tariffversionid, cubicmeter, amount
                FROM tbl_tariffrate
                WHERE tariffversionid = (
                    SELECT tariffversionid
                    FROM tbl_tariffversion
                    WHERE isactive = TRUE
                    ORDER BY createdat DESC, tariffversionid DESC
                    LIMIT 1
                )
                ORDER BY categoryid, cubicmeter;";
            using var conn = CreateConnection();
            return conn.Query<TariffsModel>(sql);
        }

        public bool AddTariffs(TariffsModel tariff)
        {
            const string sql = @"
                INSERT INTO tbl_tariffrate (categoryid, tariffversionid, cubicmeter, amount)
                VALUES (@CategoryId, @TariffVersionId, @CubicMeter, @Amount);";

            using var conn = CreateConnection();
            var result = conn.Execute(sql, new
            {
                tariff.CategoryId,
                tariff.TariffVersionId,
                CubicMeter = Convert.ToDecimal(tariff.CubicMeter),
                Amount = Convert.ToDecimal(tariff.Amount)
            });

            return result > 0;
        }

        public bool UpdateTariffs(TariffsModel tariff)
        {
            const string sql = @"
                UPDATE tbl_tariffrate
                SET categoryid = @CategoryId,
                    tariffversionid = @TariffVersionId,
                    cubicmeter = @CubicMeter,
                    amount = @Amount
                WHERE rateid = @RateId;";

            using var conn = CreateConnection();
            var result = conn.Execute(sql, new
            {
                tariff.RateId,
                tariff.CategoryId,
                tariff.TariffVersionId,
                CubicMeter = Convert.ToDecimal(tariff.CubicMeter),
                Amount = Convert.ToDecimal(tariff.Amount)
            });

            return result > 0;
        }

        public bool DeleteTariffs(int id)
        {
            const string sql = "DELETE FROM tbl_tariffrate WHERE rateid = @RateId;";
            using var conn = CreateConnection();
            return conn.Execute(sql, new { RateId = id }) > 0;
        }
    }
}
