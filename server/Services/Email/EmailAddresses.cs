// server/Services/Email/EmailAddresses.cs
//
// One recipient/sender sanity rule shared by configuration validation and the
// SMTP transport. MimeKit accepts some dot-atom strings without a domain
// ("not-an-address"), which would only fail after the worker had already
// opened an SMTP connection; require a real local@domain shape up front.

using MimeKit;

namespace server.Services.Email
{
    internal static class EmailAddresses
    {
        public static bool TryParse(string? value, out MailboxAddress address)
        {
            address = null!;
            if (string.IsNullOrWhiteSpace(value) || !MailboxAddress.TryParse(value, out var parsed))
                return false;

            var raw = parsed.Address;
            if (string.IsNullOrWhiteSpace(raw) ||
                raw.IndexOf('@') <= 0 ||
                raw.EndsWith('@') ||
                raw.Contains(' '))
            {
                return false;
            }

            address = parsed;
            return true;
        }
    }
}
