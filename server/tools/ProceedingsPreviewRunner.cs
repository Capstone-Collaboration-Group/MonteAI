using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging.Abstractions;
using server.Models.DTOs.Thesis;
using server.Repositories.Interfaces;
using server.Services.Interfaces;
using server.Services.Theses;

namespace server.Tools
{
    /// <summary>
    /// Renders the proceedings form from fixture data so the layout can be eyeballed
    /// without a database or a signed-in user:
    ///
    ///   dotnet run --project server -- --proceedings-preview [out.pdf] [--blank] [--template general|ics]
    ///
    /// --blank drops every panel comment, so Section V prints its five empty rows.
    /// --template picks the layout: "ics" (default) is the 10-section department
    /// form, "general" is the ITE / IBE "DEFENSE PROCEEDINGS" letter form.
    /// </summary>
    public static class ProceedingsPreviewRunner
    {
        public static async Task<int> RunAsync(string[] args)
        {
            var output = args
                .Skip(1)
                .FirstOrDefault(arg => !arg.StartsWith("--", StringComparison.Ordinal))
                ?? Path.Combine(Directory.GetCurrentDirectory(), "proceedings-preview.pdf");

            var blank = args.Contains("--blank", StringComparer.OrdinalIgnoreCase);
            var template = ParseTemplate(args);

            var data = BuildFixture(template);
            var service = new ProceedingsService(
                new FakeRepository(data),
                new FakeAnnotationReader(BuildComments(blank)),
                new PreviewEnvironment(FindContentRoot()),
                NullLogger<ProceedingsService>.Instance);

            var pdf = await service.GenerateProceedingsAsync(data.ThesisId, CancellationToken.None);
            if (pdf == null)
            {
                Console.Error.WriteLine("Proceedings preview failed: fixture was not found.");
                return 1;
            }

            var full = Path.GetFullPath(output);
            Directory.CreateDirectory(Path.GetDirectoryName(full)!);
            await File.WriteAllBytesAsync(full, pdf);
            Console.WriteLine($"Proceedings preview written to {full} ({pdf.Length:N0} bytes)");
            return 0;
        }

        /// <summary>--template general|ics (default ics).</summary>
        private static ProceedingsTemplate ParseTemplate(string[] args)
        {
            for (var i = 0; i < args.Length - 1; i++)
            {
                if (!args[i].Equals("--template", StringComparison.OrdinalIgnoreCase)) continue;
                return args[i + 1].Equals("general", StringComparison.OrdinalIgnoreCase)
                    ? ProceedingsTemplate.General
                    : ProceedingsTemplate.Ics;
            }

            return ProceedingsTemplate.Ics;
        }

        /// <summary>
        /// A group shaped like the real thing: five proponents (so Section X needs
        /// sorting), three panelists plus the adviser (four Section II rows), and a
        /// dated schedule. The template flag decides which form it is drawn with —
        /// the same value ClassifyTemplate would pick for an ITE / IBE institute.
        /// </summary>
        private static ProceedingsDataDto BuildFixture(ProceedingsTemplate template) => new()
        {
            ThesisId = Guid.NewGuid(),
            Template = template,
            WorkingTitle = "Barangay Records Management System with Automated Certificate Issuance and Analytics",
            DefenseDate = new DateOnly(2026, 10, 21),
            StartTime = new TimeOnly(10, 30),
            EndingTime = new TimeOnly(14, 0),
            RoomVenue = "ICSLab 3",
            SectionYearLevel = "3-A",
            AdviserId = "adv-1",
            AdviserName = "Prof. Elmer Lim",
            Programs = ["BS Information Technology"],
            VersionIds = [Guid.NewGuid()],
            // Defense order (leader first) — Section X re-sorts these A–Z.
            Members =
            [
                new ProceedingsMemberDto { Name = "Juan Miguel Santos", LastFirst = "Santos, Juan Miguel", SortKey = "santos" },
                new ProceedingsMemberDto { Name = "Maria Clara Dela Cruz", LastFirst = "Dela Cruz, Maria Clara", SortKey = "dela cruz" },
                new ProceedingsMemberDto { Name = "Angelo Reyes", LastFirst = "Reyes, Angelo", SortKey = "reyes" },
                new ProceedingsMemberDto { Name = "Kimberly Bautista", LastFirst = "Bautista, Kimberly", SortKey = "bautista" },
                new ProceedingsMemberDto { Name = "Paolo Cruz", LastFirst = "Cruz, Paolo", SortKey = "cruz" },
            ],
            Panelists =
            [
                new ProceedingsPanelistDto { Id = "p1", Name = "Dr. Ricardo Perez", Role = "Chairman" },
                new ProceedingsPanelistDto { Id = "p2", Name = "Ms. Lorna Valle", Role = "Member" },
                new ProceedingsPanelistDto { Id = "p3", Name = "Mr. Joel Tan", Role = "Member" },
            ],
        };

        /// <summary>
        /// One resolved comment with a note, one resolved without (prints "Resolved"),
        /// one still open (empty response column), a two-line comment, and the adviser's.
        /// </summary>
        private static List<ProceedingsAnnotationDto> BuildComments(bool blank) => blank
            ? []
            :
            [
                new ProceedingsAnnotationDto
                {
                    ReviewerId = "p1",
                    Comment = "Cite the reference behind the analytics figures on page 12 and make sure the dashboard source matches it.",
                    IsResolved = true,
                    ResolverNote = "Added a Data Sources subsection to Chapter 3 and cross-checked every figure.",
                    CreatedAt = "2026-10-21T10:42:00",
                },
                new ProceedingsAnnotationDto
                {
                    ReviewerId = "p2",
                    Comment = "Validate an empty e-mail address before the login form posts.",
                    IsResolved = true,
                    ResolverNote = null,
                    CreatedAt = "2026-10-21T10:55:00",
                },
                new ProceedingsAnnotationDto
                {
                    ReviewerId = "p3",
                    Comment = "Add a print preview to the certificate module.",
                    IsResolved = false,
                    CreatedAt = "2026-10-21T11:07:00",
                },
                new ProceedingsAnnotationDto
                {
                    ReviewerId = "p3",
                    Comment = "The inventory report should show the date range used for filtering, and the exported copy must carry the same range in its footer.",
                    IsResolved = true,
                    ResolverNote = "Date range now prints in the report header and the export footer.",
                    CreatedAt = "2026-10-21T11:20:00",
                },
                new ProceedingsAnnotationDto
                {
                    ReviewerId = "adv-1",
                    Comment = "Attach the signed ethics checklist before the final submission.",
                    IsResolved = false,
                    CreatedAt = "2026-10-21T11:35:00",
                },
            ];

        /// <summary>Nearest directory (from the working directory or the binaries) that holds the header strip.</summary>
        private static string FindContentRoot()
        {
            foreach (var start in new[] { Directory.GetCurrentDirectory(), AppContext.BaseDirectory })
            {
                var dir = new DirectoryInfo(start);
                while (dir != null)
                {
                    if (File.Exists(Path.Combine(dir.FullName, "assets", "images", "proceedings-header.png")))
                        return dir.FullName;
                    dir = dir.Parent;
                }
            }

            return Directory.GetCurrentDirectory();
        }

        private sealed class FakeRepository(ProceedingsDataDto data) : IProceedingsRepository
        {
            public Task<ProceedingsDataDto?> GetProceedingsDataAsync(Guid thesisId, CancellationToken cancellationToken)
                => Task.FromResult<ProceedingsDataDto?>(data);

            public Task<bool> IsStudentThesisMemberAsync(Guid thesisId, string studentId, CancellationToken cancellationToken)
                => Task.FromResult(true);

            public Task<IReadOnlyDictionary<string, string>> GetDisplayNamesAsync(
                IEnumerable<string> userIds,
                CancellationToken cancellationToken)
            {
                IReadOnlyDictionary<string, string> names = new Dictionary<string, string>
                {
                    ["adv-1"] = "Prof. Elmer Lim",
                };
                return Task.FromResult(names);
            }
        }

        private sealed class FakeAnnotationReader(List<ProceedingsAnnotationDto> comments) : IAnnotationReader
        {
            public Task<IReadOnlyList<ProceedingsAnnotationDto>> ReadAsync(
                Guid thesisId,
                IReadOnlyList<Guid> versionIds,
                CancellationToken cancellationToken)
                => Task.FromResult<IReadOnlyList<ProceedingsAnnotationDto>>(comments);
        }

        private sealed class PreviewEnvironment(string contentRoot) : IWebHostEnvironment
        {
            public string ApplicationName { get; set; } = "server";
            public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
            public string ContentRootPath { get; set; } = contentRoot;
            public string EnvironmentName { get; set; } = "Development";
            public string WebRootPath { get; set; } = contentRoot;
            public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
        }
    }
}
