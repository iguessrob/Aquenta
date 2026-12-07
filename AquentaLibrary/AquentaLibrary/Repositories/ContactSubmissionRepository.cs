using System;
using System.Collections.Generic;
using AquentaLibrary.Models;
using Dapper;

namespace AquentaLibrary.Repositories
{
    public class ContactSubmissionRepository : GenericRepository<ContactSubmissionModel>
    {
        public IEnumerable<ContactSubmissionModel> GetAllContactSubmissions()
        {
            const string sql = @"
                SELECT contactsubmissionid, fullname, accountnumber, contactnumber, email, subject, message, submittedat, status
                FROM tbl_contactsubmission
                ORDER BY submittedat DESC, contactsubmissionid DESC;";
            using var conn = CreateConnection();
            return conn.Query<ContactSubmissionModel>(sql);
        }

        public ContactSubmissionModel? GetContactSubmissionById(int id)
        {
            return GetbyId(id);
        }

        public int InsertContactSubmission(ContactSubmissionModel submission)
        {
            const string sql = @"
                INSERT INTO tbl_contactsubmission
                    (fullname, accountnumber, contactnumber, email, subject, message, submittedat, status)
                VALUES
                    (@FullName, @AccountNumber, @ContactNumber, @Email, @Subject, @Message, @SubmittedAt, @Status)
                RETURNING contactsubmissionid;";

            if (submission.SubmittedAt == default)
            {
                submission.SubmittedAt = DateTime.UtcNow;
            }
            if (string.IsNullOrWhiteSpace(submission.Status))
            {
                submission.Status = "New";
            }

            using var conn = CreateConnection();
            return conn.QuerySingle<int>(sql, submission);
        }
    }
}
