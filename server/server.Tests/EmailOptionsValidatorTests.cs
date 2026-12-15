using server.Configuration;

namespace server.Tests;

public class EmailOptionsValidatorTests
{
    private readonly EmailOptionsValidator _validator = new();

    [Fact]
    public void Disabled_SkipsValidation()
    {
        var result = _validator.Validate(null, new EmailOptions());

        Assert.True(result.Succeeded);
    }

    [Fact]
    public void EnabledWithMissingSettings_FailsWithEveryProblem()
    {
        var result = _validator.Validate(null, new EmailOptions
        {
            Enabled = true,
            MaxAttempts = 0,
        });

        Assert.False(result.Succeeded);
        Assert.Contains(result.Failures!, failure => failure.Contains("SmtpHost"));
        Assert.Contains(result.Failures!, failure => failure.Contains("FromAddress"));
        Assert.Contains(result.Failures!, failure => failure.Contains("MaxAttempts"));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(70000)]
    public void InvalidPort_Fails(int port)
    {
        var options = Valid();
        options.SmtpPort = port;
        var result = _validator.Validate(null, options);

        Assert.False(result.Succeeded);
        Assert.Contains(result.Failures!, failure => failure.Contains("SmtpPort"));
    }

    [Fact]
    public void UsernameWithoutPassword_Fails()
    {
        var options = Valid();
        options.Password = string.Empty;
        var result = _validator.Validate(null, options);

        Assert.False(result.Succeeded);
        Assert.Contains(result.Failures!, failure => failure.Contains("Password"));
    }

    [Fact]
    public void FullyConfigured_Passes()
    {
        Assert.True(_validator.Validate(null, Valid()).Succeeded);
    }

    private static EmailOptions Valid() => new()
    {
        Enabled = true,
        SmtpHost = "smtp.example.test",
        SmtpPort = 587,
        Username = "mailer@example.test",
        Password = "app-password",
        FromAddress = "mailer@example.test",
        FromName = "MonteAI",
        MaxAttempts = 3,
    };
}
