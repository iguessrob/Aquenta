using System.Collections.Generic;
using System.Linq;
using AquentaLibrary.Models;
using Dapper;
using Npgsql;

namespace AquentaLibrary.Repositories
{
    public class LandingPageRepository
    {
        protected string ConnectionString => SqlConnectionResolver.GetWorkingConnectionString();

        protected NpgsqlConnection CreateConnection()
        {
            return new NpgsqlConnection(ConnectionString);
        }

        public LandingPageSettingsModel GetSettings()
        {
            const string sql = @"
                SELECT landingpagesettingsid, officename, address, officehours, landlinenumber, emailaddress, googlemapsembedcode
                FROM tbl_landingpagesettings
                ORDER BY landingpagesettingsid
                LIMIT 1;";
            using var db = CreateConnection();
            return db.QueryFirstOrDefault<LandingPageSettingsModel>(sql);
        }

        public IEnumerable<LandingPageFaqModel> GetFaqs()
        {
            const string sql = @"
                SELECT landingpagefaqid, question, answer, sortorder
                FROM tbl_landingpagefaq
                ORDER BY sortorder, landingpagefaqid;";
            using var db = CreateConnection();
            return db.Query<LandingPageFaqModel>(sql);
        }

        public bool UpsertSettings(LandingPageSettingsModel settings)
        {
            using var db = CreateConnection();
            var existing = db.QueryFirstOrDefault<int?>(
                "SELECT landingpagesettingsid FROM tbl_landingpagesettings ORDER BY landingpagesettingsid LIMIT 1;");

            if (existing == null)
            {
                const string insert = @"
                    INSERT INTO tbl_landingpagesettings
                        (officename, address, officehours, landlinenumber, emailaddress, googlemapsembedcode)
                    VALUES
                        (@OfficeName, @Address, @OfficeHours, @LandlineNumber, @EmailAddress, @GoogleMapsEmbedCode);";
                var rows = db.Execute(insert, settings);
                return rows >= 1;
            }

            const string update = @"
                UPDATE tbl_landingpagesettings
                SET officename = @OfficeName,
                    address = @Address,
                    officehours = @OfficeHours,
                    landlinenumber = @LandlineNumber,
                    emailaddress = @EmailAddress,
                    googlemapsembedcode = @GoogleMapsEmbedCode
                WHERE landingpagesettingsid = @ExistingId;";

            var affected = db.Execute(update, new
            {
                settings.OfficeName,
                settings.Address,
                settings.OfficeHours,
                settings.LandlineNumber,
                settings.EmailAddress,
                settings.GoogleMapsEmbedCode,
                ExistingId = existing.Value
            });
            return affected >= 1;
        }

        public void SyncFaqs(IEnumerable<LandingPageFaqModel> faqs)
        {
            var orderedFaqs = (faqs ?? Enumerable.Empty<LandingPageFaqModel>())
                .Where(faq => faq != null)
                .Select((faq, index) => new LandingPageFaqModel
                {
                    LandingPageFaqID = faq.LandingPageFaqID,
                    Question = faq.Question,
                    Answer = faq.Answer,
                    SortOrder = index + 1
                })
                .ToList();

            using var db = CreateConnection();
            db.Open();
            using var tran = db.BeginTransaction();
            try
            {
                var existingFaqIds = db.Query<int>(
                    "SELECT landingpagefaqid FROM tbl_landingpagefaq;",
                    transaction: tran).ToHashSet();

                var incomingFaqIds = orderedFaqs
                    .Where(faq => faq.LandingPageFaqID > 0)
                    .Select(faq => faq.LandingPageFaqID)
                    .ToHashSet();

                var idsToDelete = existingFaqIds.Except(incomingFaqIds).ToArray();
                if (idsToDelete.Length > 0)
                {
                    db.Execute(
                        "DELETE FROM tbl_landingpagefaq WHERE landingpagefaqid = ANY(@Ids);",
                        new { Ids = idsToDelete },
                        transaction: tran);
                }

                foreach (var faq in orderedFaqs)
                {
                    if (faq.LandingPageFaqID > 0 && existingFaqIds.Contains(faq.LandingPageFaqID))
                    {
                        db.Execute(@"
                            UPDATE tbl_landingpagefaq
                            SET question = @Question,
                                answer = @Answer,
                                sortorder = @SortOrder
                            WHERE landingpagefaqid = @LandingPageFaqID;",
                            faq,
                            transaction: tran);
                    }
                    else
                    {
                        var newId = db.ExecuteScalar<int>(@"
                            INSERT INTO tbl_landingpagefaq (question, answer, sortorder)
                            VALUES (@Question, @Answer, @SortOrder)
                            RETURNING landingpagefaqid;",
                            faq,
                            transaction: tran);
                        faq.LandingPageFaqID = newId;
                    }
                }

                tran.Commit();
            }
            catch
            {
                tran.Rollback();
                throw;
            }
        }
    }
}
