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

public sealed class ThesisCatalogRepositoryTests : IAsyncLifetime
{
    private static readonly ThesisCaller Admin = new() { Id = "admin", Role = "Admin" };
    private static readonly ThesisCaller Student = new() { Id = "unrelated-student", Role = "Student" };
    private static readonly DateTime Submitted = new(2025, 1, 1);
    private readonly SqliteConnection _connection = new("Data Source=:memory:");
    private readonly AppDbContext _db;
    private readonly ThesisRepository _repository;

    public ThesisCatalogRepositoryTests()
    {
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);
        _repository = new ThesisRepository(_db);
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

    private ResearchGroup AddGroup(string institute)
    {
        var leader = new Student
        {
            Id = $"leader-{institute}", FirstName = "Sample", LastName = "Leader",
            Role = "Student", StudentNumber = institute, Email = $"{institute}@example.test",
            Institute = institute, Program = "Sample program", YearLevel = 3,
            Section = 'A', Position = "Leader", IsActive = true,
            CreatedAt = Submitted, UpdatedAt = Submitted,
        };
        var group = new ResearchGroup
        {
            Id = Guid.NewGuid(), Leader = leader, GroupName = institute, ResearchTitle = "Sample study",
            CreatedAt = Submitted, UpdatedAt = Submitted,
        };
        _db.ResearchGroups.Add(group);
        return group;
    }

    private Thesis AddThesis(string status, int day, ResearchGroup? group = null, DateTime? indexedAt = null, string uploader = "archive")
    {
        var thesis = new Thesis
        {
            Id = Guid.NewGuid(), ResearchGroup = group, Status = status, IndexedAt = indexedAt,
            SubmittedAt = Submitted.AddDays(day), UpdatedAt = Submitted,
            Title = $"Sample thesis {day}", Abstract = "Research sample", UploadedById = uploader,
        };
        _db.Theses.Add(thesis);
        return thesis;
    }

    [Fact]
    public async Task StatusAndInstituteAreAppliedBeforePaging_AndAllIncludesUnassignedTheses()
    {
        var computing = AddGroup("Institute of Computing Studies");
        var education = AddGroup("Institute of Teacher Education");
        for (var i = 0; i < 22; i++) AddThesis("Pending", i, computing);
        for (var i = 22; i < 43; i++) AddThesis("Indexed", i, computing);
        var teachingThesis = AddThesis("Indexed", 43, education);
        var archivedThesis = AddThesis("Published", 44);
        await _db.SaveChangesAsync();

        var computingFilter = new ThesisCatalogFilter("ICS", "indexed");
        var first = await _repository.GetCatalogAsync(computingFilter, 0, 20, Admin);
        var next = await _repository.GetCatalogAsync(computingFilter, 20, 20, Admin);
        Assert.Equal(20, first.Count);
        Assert.Single(next);
        Assert.All(first.Concat(next), thesis =>
        {
            Assert.Equal(computing.Id, thesis.GroupId);
            Assert.Equal("Indexed", thesis.Status);
        });
        Assert.DoesNotContain(next[0].Id, first.Select(thesis => thesis.Id));

        var all = await _repository.GetCatalogAsync(new ThesisCatalogFilter(null, "indexed"), 0, 50, Admin);
        Assert.Equal(23, all.Count);
        Assert.Contains(all, thesis => thesis.Id == teachingThesis.Id);
        Assert.Contains(all, thesis => thesis.Id == archivedThesis.Id);
    }

    [Fact]
    public async Task SearchUsesTheSelectedStatusAndInstitute()
    {
        var computing = AddGroup("ICS");
        var education = AddGroup("ITE");
        var match = AddThesis("For Revision", 0, education);
        var otherInstitute = AddThesis("Revision", 1, computing);
        for (var i = 2; i < 14; i++) AddThesis("Pending", i, education);
        await _db.SaveChangesAsync();

        var filter = new ThesisCatalogFilter("ITE", "revision");
        var exact = await _repository.SearchCatalogAsync("sample", 10, Admin, filter: filter);
        Assert.Equal(match.Id, Assert.Single(exact).Id);

        var candidates = await _repository.GetThesesByIdsAsync([match.Id, otherInstitute.Id], Admin, filter: filter);
        Assert.Equal(match.Id, Assert.Single(candidates).Id);
    }

    [Fact]
    public async Task IndexedTotalsAndYearsCoverEveryVisibleRowRegardlessOfPage()
    {
        for (var i = 0; i < 12; i++) AddThesis("Indexed", i, indexedAt: Submitted);
        AddThesis("Published", 12, indexedAt: Submitted.AddYears(1));
        AddThesis("Indexed", 13); // Counts toward the total, without inventing a year.
        AddThesis("Approved", 14, indexedAt: Submitted.AddYears(-1));

        _db.Faculties.Add(new Faculty
        {
            Id = "private-author", FirstName = "Sample", LastName = "Faculty", Email = "author@example.test",
            Role = "Faculty", Institute = "ICS", IsActive = true, CreatedAt = Submitted, UpdatedAt = Submitted,
        });
        var hidden = AddThesis("Indexed", 15, indexedAt: Submitted, uploader: "private-author");
        await _db.SaveChangesAsync();

        var adminCounts = await _repository.GetCountsAsync(Admin);
        Assert.Equal(16, adminCounts.Total);
        Assert.Equal(15, adminCounts.Indexed);
        Assert.Equal(new[] { new ThesisIndexedYearDto(2025, 13), new ThesisIndexedYearDto(2026, 1) }, adminCounts.IndexedByYear);

        var studentCounts = await _repository.GetCountsAsync(Student);
        Assert.Equal(13, studentCounts.Indexed);
        Assert.Equal(new ThesisIndexedYearDto(2025, 12), Assert.Single(studentCounts.IndexedByYear));
        var visible = await _repository.GetCatalogAsync(new ThesisCatalogFilter(null, "indexed"), 0, 20, Student);
        Assert.DoesNotContain(visible, thesis => thesis.Id == hidden.Id);
        Assert.False(await _repository.CanViewAsync(hidden.Id, Student));
    }

    [Fact]
    public async Task ThesisDetailAndMySubmissionIncludeTheDefenseBooking()
    {
        var group = AddGroup("ICS");
        var thesis = AddThesis("Scheduled", 0, group);
        var booking = new Schedule
        {
            ScheduleId = Guid.NewGuid(), ResearchGroup = group, ScheduledBy = Admin.Id,
            Date = new DateOnly(2026, 12, 10), StartTime = new TimeOnly(9, 30),
            EndingTime = new TimeOnly(10, 30), RoomVenue = "Room 201",
        };
        _db.Schedules.Add(booking);
        await _db.SaveChangesAsync();
        var leader = group.Leader!;
        leader.GroupId = group.Id;
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        var mapper = new MapperConfiguration(config => config.AddProfile<MappingProfile>(), NullLoggerFactory.Instance).CreateMapper();
        var service = new ThesisService(_repository, null!, null!, new StudentRepository(_db),
            NullLogger<ThesisService>.Instance, mapper, null!, null!, new UnchangedAbstracts(), null!, null!);
        var caller = new ThesisCaller { Id = leader.Id, Role = "Student" };

        foreach (var dto in new[] { await service.GetByIdAsync(thesis.Id, caller), await service.GetMyThesisAsync(caller.Id) })
        {
            Assert.NotNull(dto);
            Assert.Equal("Scheduled", dto.Status);
            Assert.Equal(group.Id, dto.GroupId);
            Assert.Equal(booking.Date.ToDateTime(booking.StartTime), dto.ScheduledAt);
            Assert.Equal(booking.RoomVenue, dto.ScheduledVenue);
        }
    }

    [Fact]
    public async Task ChatTitleLookup_UsesOnlyExactPublicIndexedRecords()
    {
        var published = AddThesis("Indexed", 1);
        published.Title = "A Cooperative Records System";
        var longer = AddThesis("Indexed", 2);
        longer.Title = "An Evaluation of a Cooperative Records System";
        var pending = AddThesis("Pending", 3);
        pending.Title = published.Title;
        _db.Faculties.Add(new Faculty
        {
            Id = "faculty-author", FirstName = "Sample", LastName = "Author", Email = "faculty@example.test",
            Role = "Faculty", Institute = "ICS", IsActive = true, CreatedAt = Submitted, UpdatedAt = Submitted,
        });
        var facultyOnly = AddThesis("Indexed", 4, uploader: "faculty-author");
        facultyOnly.Title = published.Title;
        await _db.SaveChangesAsync();

        var records = await _repository.FindIndexedByTitleAsync("  a cooperative records SYSTEM  ");
        Assert.Equal(published.Id, Assert.Single(records).Id);
        Assert.Empty(await _repository.FindIndexedByTitleAsync("Cooperative Records System"));
        Assert.Null(await _repository.FindIndexedByIdAsync(facultyOnly.Id));
    }

    [Theory]
    [InlineData("2024", "2024")]
    [InlineData(null, null)]
    [InlineData("unverified", null)]
    public async Task BibliographicYear_DoesNotFallBackToSubmissionYear(string? storedYear, string? expected)
    {
        var thesis = AddThesis("Indexed", 0);
        await _db.SaveChangesAsync();
        var resolver = new ThesisMetadataResolver(_repository, new UnchangedAbstracts(storedYear),
            NullLogger<ThesisMetadataResolver>.Instance);

        Assert.Equal(expected, (await resolver.ResolveBibliographicAsync(thesis.Id)).PublicationYear);
        Assert.Equal("2025", thesis.SubmittedAt?.Year.ToString());
    }

    private sealed class UnchangedAbstracts(string? year = null) : IThesisAbstractService
    {
        public Task ResolveAbstractsAsync(IEnumerable<ThesisResponseDto> dtos) => Task.CompletedTask;
        public Task SetAbstractAsync(Guid thesisId, int versionNumber, string text, IReadOnlyList<string>? authors = null, string? publicationYear = null) => throw new NotSupportedException();
        public Task<string?> GetLatestAsync(Guid thesisId) => throw new NotSupportedException();
        public Task<StoredAbstractMetadata?> GetStoredMetadataAsync(Guid thesisId) => Task.FromResult<StoredAbstractMetadata?>(new([], year));
        public Task UpdateAbstractAsync(Guid thesisId, string text) => throw new NotSupportedException();
        public Task RemoveVersionAsync(Guid thesisId, int versionNumber) => throw new NotSupportedException();
        public Task DeleteThesisAsync(Guid thesisId) => throw new NotSupportedException();
    }
}
