using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using server.Data;
using server.Models.DTOs.Faculty;
using server.Models.DTOs.User;
using server.Models.Entities;
using server.Services.Interfaces;

namespace server.Tests;

[Collection(WebFactoryCollection.Name)]
public class FacultyManagementIntegrationTests
{
    private const string AccountId = "managed-researcher";
    private const string AccountEmail = "researcher@example.test";
    private const string ProfileUrl = "/api/v1/faculty/" + AccountId;
    private const string UpdateUrl = "/api/v1/faculty/update/" + AccountId;
    private const string DeleteUrl = "/api/v1/faculty/delete/" + AccountId;

    private static HttpClient ClientFor(MfaWebFactory factory, string uid)
    {
        var token = $"fake-token-{uid}";
        factory.Firebase.Register(token, new FakeFirebaseUser(uid));
        var client = factory.CreateJsonClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static HttpClient StaffClient(MfaWebFactory factory, string role = "Admin")
    {
        factory.EnsureSchema();
        if (role == "Admin") factory.SeedAdmin("staff", "admin@pnm.edu.ph");
        else factory.SeedProgramHead("staff", "head@pnm.edu.ph", "ICS");
        return ClientFor(factory, "staff");
    }

    private static void SeedAccount(MfaWebFactory factory, string role = "Faculty", string id = AccountId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Faculties.Add(new Faculty
        {
            Id = id, Email = AccountEmail, Role = role, IsActive = true,
            FirstName = "Original", MiddleInitial = 'M', LastName = "Researcher", Suffix = "Jr.",
            Institute = role == "Guest" ? "External" : "ICS",
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow,
        });
        db.SaveChanges();
    }

    [Theory]
    [InlineData("Admin", "Faculty")]
    [InlineData("Admin", "Panelist")]
    [InlineData("Admin", "Guest")]
    [InlineData("ProgramHead", "Faculty")]
    [InlineData("ProgramHead", "Panelist")]
    [InlineData("ProgramHead", "Guest")]
    public async Task StaffCanReadEditAndRemoveFacultyBackedAccounts(string staffRole, string accountRole)
    {
        using var factory = new MfaWebFactory();
        using var client = StaffClient(factory, staffRole);
        SeedAccount(factory, accountRole);

        var listed = await client.GetFromJsonAsync<UserResponseDto[]>("/api/v1/faculty");
        Assert.Equal(accountRole == "Faculty", listed!.Any(account => account.Id == AccountId));
        Assert.Equal(accountRole, (await client.GetFromJsonAsync<UserResponseDto>(ProfileUrl))!.Role);

        var update = await client.PatchAsJsonAsync(UpdateUrl, new UpdateFacultyDto
        {
            FirstName = " Edited ", MiddleInitial = "", Suffix = "",
            Institute = accountRole == "Guest" ? null : "ITE",
        });
        Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        var profile = (await client.GetFromJsonAsync<UserResponseDto>(ProfileUrl))!;
        Assert.Equal("Edited", profile.FirstName);
        Assert.Equal("Researcher", profile.LastName);
        Assert.Null(profile.MiddleInitial);
        Assert.Null(profile.Suffix);
        Assert.Equal(AccountEmail, profile.Email);
        Assert.Equal(accountRole, profile.Role);
        Assert.Equal(accountRole == "Guest" ? "External" : "ITE", profile.Institute);

        Assert.Equal(HttpStatusCode.OK, (await client.DeleteAsync(DeleteUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(ProfileUrl)).StatusCode);
    }

    [Fact]
    public async Task FacultyCanEditTheirOwnProfileButCannotManageOtherAccounts()
    {
        using var factory = new MfaWebFactory();
        factory.EnsureSchema();
        SeedAccount(factory);
        SeedAccount(factory, id: "other-faculty");
        using var client = ClientFor(factory, "other-faculty");

        var dto = new { firstName = "Edited" };
        Assert.Equal(HttpStatusCode.OK, (await client.PatchAsJsonAsync("/api/v1/faculty/update/other-faculty", dto)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PatchAsJsonAsync(UpdateUrl, dto)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync(DeleteUrl)).StatusCode);
    }

    [Fact]
    public async Task ManagedEditsRejectCredentialAndRoleFieldsAndDoNotTargetAdmins()
    {
        using var factory = new MfaWebFactory();
        using var client = StaffClient(factory, "ProgramHead");
        SeedAccount(factory, "Guest");
        factory.SeedAdmin("admin-target", "admin-target@pnm.edu.ph");

        var invalidUpdate = new { email = "other@example.test", role = "Faculty", isActive = false };
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PatchAsJsonAsync(UpdateUrl, invalidUpdate)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PatchAsJsonAsync(UpdateUrl, new { institute = "ICS" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PatchAsJsonAsync("/api/v1/faculty/update/admin-target", new { firstName = "Edited" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync("/api/v1/faculty/delete/admin-target")).StatusCode);
    }

    [Theory]
    [InlineData("adviser")]
    [InlineData("defense")]
    [InlineData("thesis")]
    [InlineData("version")]
    public async Task RemovalDoesNotBreakLinkedAcademicRecords(string link)
    {
        using var factory = new MfaWebFactory();
        using var client = StaffClient(factory);
        SeedAccount(factory);
        factory.SeedStudent("leader", "leader@student.pnm.edu.ph");
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            if (link == "adviser")
            {
                db.ResearchGroups.Add(new ResearchGroup
                {
                    Id = Guid.NewGuid(), AdviserId = AccountId, LeaderId = "leader",
                    GroupName = "Example group", ResearchTitle = "Example manuscript",
                    CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow,
                });
            }
            else if (link == "defense")
            {
                db.Schedules.Add(new Schedule
                {
                    ScheduleId = Guid.NewGuid(), ScheduledBy = "staff", RoomVenue = "A1",
                    Date = new DateOnly(2026, 12, 10), StartTime = new TimeOnly(8, 0), EndingTime = new TimeOnly(9, 0),
                    Panelists = { new PanelistSchedule { PanelistId = AccountId, PanelistType = PanelistType.Faculty } },
                });
            }
            else
            {
                var thesis = new Thesis
                {
                    Id = Guid.NewGuid(), Title = "Example manuscript", Abstract = "Example abstract",
                    UploadedById = link == "thesis" ? AccountId : "leader", UpdatedAt = DateTime.UtcNow,
                };
                db.Theses.Add(thesis);
                if (link == "version")
                    db.ThesisVersions.Add(new ThesisVersion
                    {
                        Id = Guid.NewGuid(), Thesis = thesis, VersionNumber = 1,
                        UploadedById = AccountId, UploadedAt = DateTime.UtcNow,
                    });
            }
            await db.SaveChangesAsync();
        }

        Assert.Equal(HttpStatusCode.Conflict, (await client.DeleteAsync(DeleteUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(ProfileUrl)).StatusCode);
    }

    [Fact]
    public async Task RemovedAccountCannotUsePreviouslyIssuedMfaAccessToken()
    {
        using var factory = new MfaWebFactory();
        using var staff = StaffClient(factory);
        SeedAccount(factory, "Panelist");
        using var scope = factory.Services.CreateScope();
        var tokens = scope.ServiceProvider.GetRequiredService<ISessionTokenService>()
            .IssueSessionTokens(AccountId, "Panelist", AccountEmail);
        using var panelist = factory.CreateJsonClient();
        panelist.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.AccessToken);

        Assert.Equal(HttpStatusCode.OK, (await panelist.GetAsync("/api/v1/user/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await staff.DeleteAsync(DeleteUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await panelist.GetAsync("/api/v1/user/me")).StatusCode);
    }
}
