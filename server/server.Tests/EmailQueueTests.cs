using server.Infrastructure;

namespace server.Tests;

// EmailQueue.Count is read by EmailWorker at shutdown. ChannelReader.Count
// throws NotSupportedException on the unbounded channel used here, so the
// count is maintained by hand — and it must never throw, because an exception
// escaping a hosted service takes the whole host down.
public class EmailQueueTests
{
    [Fact]
    public void Count_EmptyQueue_IsZeroAndDoesNotThrow()
    {
        var queue = new EmailQueue();

        Assert.Equal(0, queue.Count);
    }

    [Fact]
    public void Enqueue_IncrementsCount()
    {
        var queue = new EmailQueue();

        queue.Enqueue(Job("first@example.test"));
        queue.Enqueue(Job("second@example.test"));

        Assert.Equal(2, queue.Count);
    }

    [Fact]
    public async Task DequeueAll_DecrementsCount()
    {
        var queue = new EmailQueue();
        queue.Enqueue(Job("first@example.test"));
        queue.Enqueue(Job("second@example.test"));

        await foreach (var job in queue.DequeueAllAsync(CancellationToken.None))
        {
            Assert.Equal("first@example.test", job.To);
            Assert.Equal(1, queue.Count);
            break;
        }
    }

    [Fact]
    public async Task DequeueAll_StopsWhenCancelled()
    {
        var queue = new EmailQueue();
        using var cts = new CancellationTokenSource();

        var drained = Task.Run(async () =>
        {
            await foreach (var _ in queue.DequeueAllAsync(cts.Token))
            {
            }
        });

        await cts.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => drained);
        Assert.Equal(0, queue.Count);
    }

    private static EmailJob Job(string to) =>
        new(to, "Subject", "<p>HTML</p>", "text");
}
