// server/Configuration/EmailOptionsValidator.cs
//
// Startup validation for the optional SMTP transport. Email is disabled by
// default (fresh clone / Testing); when an environment turns it on, a
// half-configured block must fail loudly at boot instead of retrying three
// times and dropping every security notice at runtime.

using Microsoft.Extensions.Options;
using server.Services.Email;

namespace server.Configuration
{
    public sealed class EmailOptionsValidator : IValidateOptions<EmailOptions>
    {
        public ValidateOptionsResult Validate(string? name, EmailOptions options)
        {
            if (!options.Enabled) return ValidateOptionsResult.Success;

            var failures = new List<string>();

            if (string.IsNullOrWhiteSpace(options.SmtpHost))
                failures.Add("Email:SmtpHost is required when Email:Enabled is true.");

            if (options.SmtpPort is < 1 or > 65535)
                failures.Add("Email:SmtpPort must be between 1 and 65535.");

            if (!EmailAddresses.TryParse(options.FromAddress, out _))
                failures.Add("Email:FromAddress must be a valid email address when Email:Enabled is true.");

            if (options.MaxAttempts < 1)
                failures.Add("Email:MaxAttempts must be at least 1.");

            if (!string.IsNullOrEmpty(options.Username) && string.IsNullOrEmpty(options.Password))
                failures.Add("Email:Password is required when Email:Username is set.");

            return failures.Count == 0
                ? ValidateOptionsResult.Success
                : ValidateOptionsResult.Fail(failures);
        }
    }
}
