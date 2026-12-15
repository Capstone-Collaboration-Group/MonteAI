using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using server.Configuration;
using server.Infrastructure;
using server.Services.Email;

namespace server.Tests;

public class EmailServiceTests
{
    [Fact]
    public void Disabled_DoesNotEnqueue()
    {
        var queue = new RecordingQueue();
        var service = CreateService(queue, new EmailOptions { Enabled = false });

        service.Queue("student@example.test", "Subject", "<p>HTML</p>", "text");

        Assert.Equal(0, queue.Count);
    }

    [Fact]
    public void InvalidRecipient_DoesNotEnqueue()
    {
        var queue = new RecordingQueue();
        var service = CreateService(queue, new EmailOptions { Enabled = true });

        service.Queue("not-an-address", "Subject", "<p>HTML</p>", "text");

        Assert.Equal(0, queue.Count);
    }

    [Fact]
    public void ValidRecipient_Enqueues()
    {
        var queue = new RecordingQueue();
        var service = CreateService(queue, new EmailOptions { Enabled = true });

        service.Queue("student@example.test", "Subject", "<p>HTML</p>", "text");

        var job = Assert.Single(queue.Jobs);
        Assert.Equal("student@example.test", job.To);
        Assert.Equal("Subject", job.Subject);
    }

    [Fact]
    public async Task MissingFromAddress_ThrowsBeforeConnecting()
    {
        var service = CreateService(new RecordingQueue(), new EmailOptions
        {
            Enabled = true,
            SmtpHost = "127.0.0.1",
            FromAddress = string.Empty,
        });

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            service.SendAsync(new EmailJob("student@example.test", "Subject", "<p>HTML</p>", "text")));
    }

    private static EmailService CreateService(IEmailQueue queue, EmailOptions options) =>
        new(queue, Options.Create(options), NullLogger<EmailService>.Instance);

    private sealed class RecordingQueue : IEmailQueue
    {
        public List<EmailJob> Jobs { get; } = [];

        public int Count => Jobs.Count;

        public void Enqueue(EmailJob job) => Jobs.Add(job);

        public async IAsyncEnumerable<EmailJob> DequeueAllAsync(
            [System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken cancellationToken)
        {
            foreach (var job in Jobs)
            {
                cancellationToken.ThrowIfCancellationRequested();
                yield return job;
            }
            await Task.CompletedTask;
        }
    }
}
