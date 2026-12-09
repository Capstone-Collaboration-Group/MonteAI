using AutoMapper;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using server.Data;
using server.Mappings;
using server.Models.DTOs.Thesis;
using server.Models.Entities;
using server.Repositories;
using server.Services.Interfaces;
using server.Services.Theses;

namespace server.Tests;

public sealed class ThesisVersionDeletionTests : IAsyncLifetime
{
    private static readonly DateTime Uploaded = new(2026, 1, 1);
    private readonly SqliteConnection _connection = new("Data Source=:memory:");
    private readonly AppDbContext _db;
    private readonly ThesisRepository _thesisRepository;
    private readonly ThesisVersionRepository _versionRepository;
    private readonly ThesisService _service;

    public ThesisVersionDeletionTests()
    {
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        _thesisRepository = new ThesisRepository(_db);
        _versionRepository = new ThesisVersionRepository(_db);
        var mapper = new MapperConfiguration(
            config => config.AddProfile<MappingProfile>(), NullLoggerFactory.Instance).CreateMapper();
        _service = new ThesisService(
            _thesisRepository, _versionRepository, null!, new StudentRepository(_db),
            NullLogger<ThesisService>.Instance, mapper, null!, null!,
            new UnusedAbstracts(), null!, null!);
    }

    public async Task InitializeAsync()
    {
        await _connection.OpenAsync();
        await _db.Database.EnsureCreatedAsync();
    }

    public async Task DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private Thesis AddThesis(string status = "Scheduled")
    {
        var thesis = new Thesis
        {
            Id = Guid.NewGuid(), Status = status, SubmittedAt = Uploaded, UpdatedAt = Uploaded,
            Title = "Scheduled manuscript", Abstract = "Research sample", UploadedById = "leader",
        };
        _db.Theses.Add(thesis);
        return thesis;
    }

    private ThesisVersion AddVersion(Thesis thesis, int number)
    {
        var version = new ThesisVersion
        {
            Id = Guid.NewGuid(), ThesisId = thesis.Id, VersionNumber = number,
            FilePath = $"theses/{thesis.Id}/versions/{number}.pdf", UploadedAt = Uploaded,
            UploadedById = "leader",
        };
        _db.ThesisVersions.Add(version);
        return version;
    }

    [Fact]
    public async Task AScheduledThesisKeepsItsInitialVersion()
    {
        var thesis = AddThesis("Scheduled");
        var initial = AddVersion(thesis, 1);
        await _db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<InvalidOperationException>(
            () => _service.DeleteThesisVersionById(thesis.Id, initial.Id, "admin", isAdmin: true));

        Assert.Contains("scheduled", error.Message, StringComparison.OrdinalIgnoreCase);
        Assert.True(await _db.Theses.AnyAsync(t => t.Id == thesis.Id));
        Assert.True(await _db.ThesisVersions.AnyAsync(v => v.Id == initial.Id));
    }

    [Fact]
    public async Task AnUnscheduledThesisCanDeleteItsInitialVersion()
    {
        var thesis = AddThesis("Pending");
        var initial = AddVersion(thesis, 1);
        await _db.SaveChangesAsync();

        var deleted = await _service.DeleteThesisVersionById(thesis.Id, initial.Id, "admin", isAdmin: true);

        Assert.True(deleted);
        _db.ChangeTracker.Clear();
        Assert.False(await _db.Theses.AnyAsync(t => t.Id == thesis.Id));
        Assert.False(await _db.ThesisVersions.AnyAsync(v => v.Id == initial.Id));
    }

    [Fact]
    public async Task LaterRevisionsCanBeDeletedAndTheInitialVersionStays()
    {
        var thesis = AddThesis();
        var initial = AddVersion(thesis, 1);
        var revision = AddVersion(thesis, 2);
        await _db.SaveChangesAsync();

        var deleted = await _service.DeleteThesisVersionById(thesis.Id, revision.Id, "admin", isAdmin: true);

        Assert.True(deleted);
        _db.ChangeTracker.Clear();
        var remaining = await _db.ThesisVersions.Where(v => v.ThesisId == thesis.Id).ToListAsync();
        Assert.Equal(initial.Id, Assert.Single(remaining).Id);
    }

    [Fact]
    public async Task PruningOlderVersionsKeepsTheInitialVersion()
    {
        var thesis = AddThesis();
        var initial = AddVersion(thesis, 1);
        var second = AddVersion(thesis, 2);
        var third = AddVersion(thesis, 3);
        await _db.SaveChangesAsync();

        var pruned = await _service.DeleteThesisVersion(thesis.Id, "admin", isAdmin: true);

        Assert.True(pruned);
        _db.ChangeTracker.Clear();
        var remaining = await _db.ThesisVersions
            .Where(v => v.ThesisId == thesis.Id)
            .OrderBy(v => v.VersionNumber)
            .ToListAsync();
        Assert.Equal(new[] { 1, 3 }, remaining.Select(v => v.VersionNumber));
        Assert.DoesNotContain(remaining, version => version.Id == second.Id);
        Assert.Contains(remaining, version => version.Id == initial.Id);
        Assert.Contains(remaining, version => version.Id == third.Id);
    }

    [Fact]
    public async Task PruningAnUnscheduledThesisRemovesTheInitialVersionToo()
    {
        var thesis = AddThesis("Pending");
        AddVersion(thesis, 1);
        var second = AddVersion(thesis, 2);
        await _db.SaveChangesAsync();

        Assert.True(await _service.DeleteThesisVersion(thesis.Id, "admin", isAdmin: true));

        _db.ChangeTracker.Clear();
        var remaining = await _db.ThesisVersions.Where(v => v.ThesisId == thesis.Id).ToListAsync();
        Assert.Equal(second.Id, Assert.Single(remaining).Id);
    }

    private sealed class UnusedAbstracts : IThesisAbstractService
    {
        public Task ResolveAbstractsAsync(IEnumerable<ThesisResponseDto> dtos) => Task.CompletedTask;
        public Task SetAbstractAsync(Guid thesisId, int versionNumber, string text, IReadOnlyList<string>? authors = null, string? publicationYear = null) => throw new NotSupportedException();
        public Task<string?> GetLatestAsync(Guid thesisId) => throw new NotSupportedException();
        public Task<StoredAbstractMetadata?> GetStoredMetadataAsync(Guid thesisId) => throw new NotSupportedException();
        public Task UpdateAbstractAsync(Guid thesisId, string text) => throw new NotSupportedException();
        public Task RemoveVersionAsync(Guid thesisId, int versionNumber) => throw new NotSupportedException();
        public Task DeleteThesisAsync(Guid thesisId) => throw new NotSupportedException();
    }
}
