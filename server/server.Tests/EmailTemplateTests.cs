using server.Services.Email;

namespace server.Tests;

// Guards the raw-string interpolation in EmailTemplates.Layout: a missing "$"
// ships "{heading}"/"{bodyHtml}" as literal text in every HTML email.
public class EmailTemplateTests
{
    private static readonly DateTime ChangedAt = new(2026, 12, 14, 9, 5, 0, DateTimeKind.Utc);
    private const string ExpectedTime = "December 14, 2026 at 9:05 AM UTC";

    [Fact]
    public void PasswordChanged_RendersHeadingBodyAndTimestamp()
    {
        var content = EmailTemplates.PasswordChanged("Ana Santos", ChangedAt);

        Assert.Contains("password was changed", content.Subject, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("Password changed", content.Html);
        Assert.Contains("Ana Santos", content.Html);
        Assert.Contains(ExpectedTime, content.Html);
        Assert.Contains("reset your password", content.Html);
        AssertNoPlaceholders(content.Html);
    }

    [Fact]
    public void MfaEnabled_RendersHeadingBodyAndTimestamp()
    {
        var content = EmailTemplates.MfaEnabled("Ana Santos", ChangedAt);

        Assert.Contains("Multi-factor authentication is ON", content.Html);
        Assert.Contains("Ana Santos", content.Html);
        Assert.Contains(ExpectedTime, content.Html);
        Assert.Contains("authenticator app", content.Html);
        AssertNoPlaceholders(content.Html);
    }

    [Fact]
    public void MfaDisabled_RendersHeadingBodyAndTimestamp()
    {
        var content = EmailTemplates.MfaDisabled("Ana Santos", ChangedAt);

        Assert.Contains("Multi-factor authentication is OFF", content.Html);
        Assert.Contains("Ana Santos", content.Html);
        Assert.Contains(ExpectedTime, content.Html);
        Assert.Contains("re-enable MFA", content.Html);
        AssertNoPlaceholders(content.Html);
    }

    [Fact]
    public void RecipientName_IsHtmlEncodedButPlainTextStaysRaw()
    {
        var content = EmailTemplates.PasswordChanged("Ana & <QA>", ChangedAt);

        Assert.Contains("Ana &amp; &lt;QA&gt;", content.Html);
        Assert.DoesNotContain("Ana & <QA>", content.Html);
        Assert.Contains("Ana & <QA>", content.Text);
    }

    [Fact]
    public void Simple_EscapesParagraphText()
    {
        var content = EmailTemplates.Simple("Subject", "Heading", "Use <this> & that", "text body");

        Assert.Contains("Heading", content.Html);
        Assert.Contains("Use &lt;this&gt; &amp; that", content.Html);
        Assert.DoesNotContain("Use <this> & that", content.Html);
        Assert.Equal("text body", content.Text);
    }

    private static void AssertNoPlaceholders(string html)
    {
        Assert.DoesNotContain("{heading}", html);
        Assert.DoesNotContain("{bodyHtml}", html);
    }
}
