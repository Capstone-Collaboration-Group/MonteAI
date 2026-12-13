// server/server.Tests/AuthorWithholdingTests.cs
//
// Author-name withholding (D1–D4): the names of opting-out authors must never
// reach an AI/vector surface, while the catalog and the PDF keep showing them.
//
// The policy is enforced in ONE place — ThesisMetadataResolver — so these tests
// pin that contract: withholding beats every metadata source (including a
// caller-supplied "preferred" value), stale names on retrieved chunks/sources
// are cleared, and the APA no-author form is produced.

using Microsoft.Extensions.Logging.Abstractions;
using server.Models.DTOs.ChatMessage;
using server.Models.DTOs.Thesis;
using server.Models.Entities;
using server.Models.Retrieval;
using server.Repositories.Interfaces;
using server.Services.AI;
using server.Services.Interfaces;
using server.Services.Theses;

namespace server.Tests;

public class AuthorWithholdingTests
{
    private static readonly Guid ThesisId = Guid.Parse("11111111-2222-3333-4444-555555555555");

    // ── resolver: withholding wins over every source ──────────────────────

    [Fact]
    public async Task ResolveAsync_WithheldThesis_DropsAuthorsAndFlags()
    {
        var resolver = BuildResolver(Thesis(authorsWithheld: true));

        // A preferred value is what an admin edit / re-ingest would pass — it
        // must NOT be able to re-introduce the names.
        var resolved = await resolver.ResolveAsync(
            ThesisId, preferredAuthors: "Dela Cruz, Juan", preferredPublicationYear: "2024");

        Assert.Null(resolved.Authors);
        Assert.True(resolved.AuthorsWithheld);
        // The year is not personal data in the same sense and still resolves.
        Assert.Equal("2024", resolved.PublicationYear);
    }

    [Fact]
    public async Task ResolveAsync_NotWithheld_StillResolvesAuthors()
    {
        var resolver = BuildResolver(Thesis(authorsWithheld: false));

        var resolved = await resolver.ResolveAsync(ThesisId);

        Assert.Equal("Juan Dela Cruz", resolved.Authors);
        Assert.False(resolved.AuthorsWithheld);
        Assert.Equal("2020", resolved.PublicationYear); // fallback: SubmittedAt year
    }

    [Fact]
    public async Task ResolveBibliographicAsync_WithheldThesis_DropsAuthors()
    {
        var resolver = BuildResolver(Thesis(authorsWithheld: true));

        var resolved = await resolver.ResolveBibliographicAsync(ThesisId);

        Assert.Null(resolved.Authors);
        Assert.True(resolved.AuthorsWithheld);
    }

    // ── read-side enrichment: policy invariant on stale data ──────────────

    [Fact]
    public async Task EnrichAsync_WithheldChunk_ClearsStaleAuthors()
    {
        var resolver = BuildResolver(Thesis(authorsWithheld: true));
        var chunks = new List<Chunk>
        {
            // Legacy vector written before the flag existed: names present.
            new("abstract body", "Some title", null, "Dela Cruz, Juan", "2020", null, "0.9",
                ThesisId.ToString(), AuthorsWithheld: true),
        };

        await resolver.EnrichAsync(chunks);

        Assert.Null(chunks[0].Authors);
        Assert.True(chunks[0].AuthorsWithheld);
    }

    [Fact]
    public async Task EnrichAsync_ChunkOfWithheldThesisWithoutFlag_IsClearedByLookup()
    {
        var resolver = BuildResolver(Thesis(authorsWithheld: true));
        var chunks = new List<Chunk>
        {
            // No vector flag (pre-flag vector), authors back-filled from SQL.
            new("abstract body", "Some title", null, null, null, null, "0.9", ThesisId.ToString()),
        };

        await resolver.EnrichAsync(chunks);

        Assert.Null(chunks[0].Authors);
        Assert.True(chunks[0].AuthorsWithheld);
    }

    [Fact]
    public async Task EnrichAsync_WithheldSource_ClearsStaleAuthors()
    {
        var resolver = BuildResolver(Thesis(authorsWithheld: true));
        var sources = new List<ChatSourceDto>
        {
            new() { ThesisId = ThesisId.ToString(), Title = "T", Authors = "Dela Cruz, Juan", AuthorsWithheld = true },
        };

        await resolver.EnrichAsync(sources);

        Assert.Null(sources[0].Authors);
        Assert.True(sources[0].AuthorsWithheld);
    }

    // ── citations: APA 7 no-author form ───────────────────────────────────

    [Fact]
    public void FormatApa7_WithheldAuthors_IsTitleFirstAndNeverNamesThem()
    {
        var citation = new ApaCitationFormatter().FormatApa7(new ChatSourceDto
        {
            Title = "Assessing Cloud-based Platforms",
            // Defence in depth: even a stale DTO carrying names must not leak.
            Authors = "Dela Cruz, Juan",
            AuthorsWithheld = true,
            PublicationYear = "2024",
        });

        Assert.StartsWith("Assessing Cloud-based Platforms", citation);
        Assert.DoesNotContain("Dela Cruz", citation);
    }

    [Fact]
    public void FormatApa7_VisibleAuthors_StillUsesThem()
    {
        var citation = new ApaCitationFormatter().FormatApa7(new ChatSourceDto
        {
            Title = "Assessing Cloud-based Platforms",
            Authors = "Juan Dela Cruz",
            PublicationYear = "2024",
        });

        Assert.StartsWith("Cruz, J. D.", citation);
    }

    // ── fixtures ──────────────────────────────────────────────────────────

    private static ThesisMetadataResolver BuildResolver(Thesis thesis) =>
        new(new FakeThesisRepository(thesis),
            // Firestore is empty in these fixtures: authors would have to come
            // from the research group, which is exactly what withholding blocks.
            new EmptyAbstractService(),
            NullLogger<ThesisMetadataResolver>.Instance);

    private static Thesis Thesis(bool authorsWithheld) => new()
    {
        Id = ThesisId,
        Title = "Assessing Cloud-based Platforms for Self-Paced Skill Enhancement",
        Abstract = ThesisId.ToString(),
        UploadedById = "student-1",
        Status = "Indexed",
        AuthorsWithheld = authorsWithheld,
        SubmittedAt = new DateTime(2020, 6, 1, 0, 0, 0, DateTimeKind.Utc),
        ResearchGroup = new ResearchGroup
        {
            Id = Guid.NewGuid(),
            GroupName = "Group Alpha",
            Students =
            [
                new Student
                {
                    Id = "student-1",
                    FirstName = "Juan",
                    LastName = "Dela Cruz",
                },
            ],
        },
    };

    private sealed class FakeThesisRepository(Thesis thesis) : IThesisRepository
    {
        public Task<Thesis?> GetThesisByIdAsync(Guid id) =>
            Task.FromResult<Thesis?>(id == thesis.Id ? thesis : null);

        public Task<bool> SetAuthorsWithheldAsync(Guid id, bool authorsWithheld)
        {
            if (id != thesis.Id) return Task.FromResult(false);
            thesis.AuthorsWithheld = authorsWithheld;
            return Task.FromResult(true);
        }

        // Everything below is unrelated to metadata resolution.
        public Task<IEnumerable<Thesis>> GetFirst20ThesisAsync(string? program = null, ThesisCaller? caller = null) =>
            throw new NotSupportedException();

        public Task<IReadOnlyList<Thesis>> GetCatalogAsync(ThesisCatalogFilter filter, int skip, int take,
            ThesisCaller? caller, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<bool> CanViewAsync(Guid id, ThesisCaller? caller) => throw new NotSupportedException();

        public Task<ThesisCountsDto> GetCountsAsync(ThesisCaller? caller) => throw new NotSupportedException();

        public Task<IReadOnlyDictionary<string, string>> ResolveSubmitterRolesAsync(
            IReadOnlyCollection<string> uploadedByIds) => throw new NotSupportedException();

        public Task<Thesis?> GetByGroupIdAsync(Guid groupId) => throw new NotSupportedException();

        public Task<IEnumerable<Thesis>> GetSchedulableThesesAsync() => throw new NotSupportedException();

        public Task<Thesis?> GetLatestByUploadedByIdAsync(string uploadedById) => throw new NotSupportedException();

        public Task<IReadOnlyList<Thesis>> SearchByKeywordAsync(string term, int limit,
            CancellationToken cancellationToken = default) => throw new NotSupportedException();

        public Task<IReadOnlyList<Thesis>> FindIndexedByTitleAsync(string title,
            CancellationToken cancellationToken = default) => throw new NotSupportedException();

        public Task<Thesis?> FindIndexedByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<IReadOnlyList<Thesis>> SearchCatalogAsync(string term, int limit, ThesisCaller? caller,
            CancellationToken cancellationToken = default, ThesisCatalogFilter? filter = null) =>
            throw new NotSupportedException();

        public Task<IReadOnlyList<Thesis>> GetThesesByIdsAsync(IReadOnlyCollection<Guid> thesisIds,
            ThesisCaller? caller, CancellationToken cancellationToken = default,
            ThesisCatalogFilter? filter = null) => throw new NotSupportedException();

        public Task<Thesis> SubmitAsync(Thesis thesis) => throw new NotSupportedException();

        public Task<bool> ExistsByGroupIdAsync(Guid groupId) => throw new NotSupportedException();

        public Task<bool> UpdateDetailsAsync(Guid id, Thesis thesis) => throw new NotSupportedException();

        public Task<bool> UpdateStatusAsync(Guid id, Thesis updateStatusDto) => throw new NotSupportedException();

        public Task<bool> DeleteThesisAsync(Guid id) => throw new NotSupportedException();
    }

    private sealed class EmptyAbstractService : IThesisAbstractService
    {
        public Task SetAbstractAsync(Guid thesisId, int versionNumber, string text,
            IReadOnlyList<string>? authors = null, string? publicationYear = null) =>
            throw new NotSupportedException();

        public Task<string?> GetLatestAsync(Guid thesisId) => Task.FromResult<string?>(null);

        public Task<StoredAbstractMetadata?> GetStoredMetadataAsync(Guid thesisId) =>
            Task.FromResult<StoredAbstractMetadata?>(null);

        public Task UpdateAbstractAsync(Guid thesisId, string text) => throw new NotSupportedException();

        public Task RemoveVersionAsync(Guid thesisId, int versionNumber) => throw new NotSupportedException();

        public Task DeleteThesisAsync(Guid thesisId) => throw new NotSupportedException();

        public Task ResolveAbstractsAsync(IEnumerable<ThesisResponseDto> dtos) => Task.CompletedTask;
    }
}
