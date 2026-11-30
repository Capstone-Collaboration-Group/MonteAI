using Microsoft.EntityFrameworkCore;
using server.Data;
using server.Models.DTOs.Thesis;
using server.Models.Entities;
using server.Repositories.Interfaces;

namespace server.Repositories
{
    public class ProceedingsRepository : IProceedingsRepository
    {
        private readonly AppDbContext _db;

        public ProceedingsRepository(AppDbContext db)
        {
            _db = db;
        }

        public async Task<ProceedingsDataDto?> GetProceedingsDataAsync(
            Guid thesisId,
            CancellationToken cancellationToken)
        {
            var thesis = await _db.Theses
                .AsNoTracking()
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Adviser)
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Leader)
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Students)
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Schedules)
                        .ThenInclude(s => s.Panelists)
                .FirstOrDefaultAsync(t => t.Id == thesisId, cancellationToken);

            if (thesis == null) return null;

            var data = new ProceedingsDataDto
            {
                ThesisId = thesis.Id,
                WorkingTitle = thesis.Title,
                VersionIds = await _db.ThesisVersions
                    .AsNoTracking()
                    .Where(v => v.ThesisId == thesisId)
                    .OrderByDescending(v => v.VersionNumber)
                    .ThenByDescending(v => v.UploadedAt)
                    .Select(v => v.Id)
                    .Take(1)
                    .ToListAsync(cancellationToken),
            };

            var group = thesis.ResearchGroup;
            if (group == null) return data;

            var students = (group.Students ?? []).ToList();

            data.Members = students
                .OrderBy(s => s.Id == group.LeaderId ? 0 : 1) // leader signs first
                .ThenBy(s => s.LastName)
                .ThenBy(s => s.FirstName)
                .Select(s => new ProceedingsMemberDto
                {
                    Name = FormatName(s),
                    LastFirst = FormatLastFirst(s),
                    SortKey = (s.LastName ?? string.Empty).Trim().ToLowerInvariant(),
                })
                .Where(m => m.Name.Length > 0 || m.LastFirst.Length > 0)
                .ToList();

            // Section / Year Level is one value for the whole group; a group
            // that spans sections prints each distinct one, comma-separated.
            var sectionLabels = students
                .Select(SectionYearLabel)
                .Where(label => label.Length > 0)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
            data.SectionYearLevel = sectionLabels.Count > 0
                ? string.Join(", ", sectionLabels)
                : null;

            data.Programs = students
                .Select(s => s.Program ?? s.Institute)
                .Where(p => !string.IsNullOrWhiteSpace(p))
                .Select(p => p!)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            // Account program check: the ITE / IBE "DEFENSE PROCEEDINGS"
            // template renders only when at least one group member's institute
            // matches those programs; ICS (or an unknown institute) keeps the
            // department's 10-section form.
            data.Template = ClassifyTemplate(students);

            if (group.Adviser != null)
            {
                data.AdviserId = group.Adviser.Id;
                data.AdviserName = FormatName(group.Adviser);
            }

            // Latest scheduled defense carries the panel line-up.
            var schedule = (group.Schedules ?? [])
                .OrderByDescending(s => s.Date)
                .ThenByDescending(s => s.StartTime)
                .FirstOrDefault();
            data.DefenseDate = schedule?.Date;
            data.StartTime = schedule?.StartTime;
            data.EndingTime = schedule?.EndingTime;
            data.RoomVenue = string.IsNullOrWhiteSpace(schedule?.RoomVenue)
                ? null
                : schedule!.RoomVenue;

            var panelistRows = (schedule?.Panelists ?? [])
                .OrderByDescending(p => p.Role != null && p.Role.Contains("chair", StringComparison.OrdinalIgnoreCase))
                .ThenBy(p => p.CreatedAt)
                .ToList();

            if (panelistRows.Count == 0) return data;

            var names = await GetDisplayNamesAsync(
                panelistRows.Select(p => p.PanelistId),
                cancellationToken);

            for (var i = 0; i < panelistRows.Count; i++)
            {
                var row = panelistRows[i];
                names.TryGetValue(row.PanelistId, out var name);

                data.Panelists.Add(new ProceedingsPanelistDto
                {
                    Id = row.PanelistId,
                    Name = name ?? string.Empty,
                    // The schedule modal does not always capture a role — the
                    // template's fixed line-up (Chairman + Members) is the fallback.
                    Role = !string.IsNullOrWhiteSpace(row.Role)
                        ? row.Role!
                        : i == 0 ? "Chairman" : "Member",
                });
            }

            return data;
        }

        public Task<bool> IsStudentThesisMemberAsync(
            Guid thesisId,
            string studentId,
            CancellationToken cancellationToken)
        {
            return _db.Theses
                .AsNoTracking()
                .AnyAsync(
                    thesis => thesis.Id == thesisId
                        && thesis.ResearchGroup != null
                        && thesis.ResearchGroup.Students.Any(student => student.Id == studentId),
                    cancellationToken);
        }

        public async Task<IReadOnlyDictionary<string, string>> GetDisplayNamesAsync(
            IEnumerable<string> userIds,
            CancellationToken cancellationToken)
        {
            var ids = userIds
                .Where(id => !string.IsNullOrWhiteSpace(id))
                .Distinct(StringComparer.Ordinal)
                .ToList();

            var map = new Dictionary<string, string>(StringComparer.Ordinal);
            if (ids.Count == 0) return map;

            // A reviewer id is a Firebase UID, and every role table uses the UID
            // as its primary key — so the same id may resolve in only one table.
            var students = await _db.Students.AsNoTracking().Where(u => ids.Contains(u.Id)).ToListAsync(cancellationToken);
            var faculties = await _db.Faculties.AsNoTracking().Where(u => ids.Contains(u.Id)).ToListAsync(cancellationToken);
            var heads = await _db.ProgramHeads.AsNoTracking().Where(u => ids.Contains(u.Id)).ToListAsync(cancellationToken);
            var admins = await _db.Admins.AsNoTracking().Where(u => ids.Contains(u.Id)).ToListAsync(cancellationToken);

            // Each role table declares its own Id (the Firebase UID) — the shared
            // User base does not carry one, so seed the map per table.
            void Add(string id, User user)
            {
                var name = FormatName(user);
                if (name.Length > 0) map[id] = name;
            }

            foreach (var u in students) Add(u.Id, u);
            foreach (var u in faculties) Add(u.Id, u);
            foreach (var u in heads) Add(u.Id, u);
            foreach (var u in admins) Add(u.Id, u);

            return map;
        }

        private static string FormatName(User user)
        {
            var parts = new List<string>(4);

            if (!string.IsNullOrWhiteSpace(user.FirstName)) parts.Add(user.FirstName.Trim());
            if (user.MiddleInitial is char middle && middle != '\0') parts.Add($"{middle}.");
            if (!string.IsNullOrWhiteSpace(user.LastName)) parts.Add(user.LastName.Trim());
            if (!string.IsNullOrWhiteSpace(user.Suffix)) parts.Add(user.Suffix.Trim());

            return string.Join(' ', parts);
        }

        /// <summary>"Dela Cruz, Juan" — the format Section X of the proceedings prints.</summary>
        private static string FormatLastFirst(User user)
        {
            var last = user.LastName?.Trim() ?? string.Empty;
            var first = user.FirstName?.Trim() ?? string.Empty;
            var suffix = user.Suffix?.Trim() ?? string.Empty;

            if (last.Length == 0) return FormatName(user);

            var name = first.Length == 0 ? last : $"{last}, {first}";
            return suffix.Length == 0 ? name : $"{name} {suffix}";
        }

        // Institute keyword → program, mirroring ThesisRepository.ProgramKeywords
        // (matched case-insensitively against a student's Institute — NOT their
        // Program value, which can contain "ics" and "technology" at once, e.g.
        // "BS Information Technology"). Bare "education" is not an ITE keyword
        // on purpose: it would collide with "Institute of Business Education".
        private static readonly string[] IteKeywords =
            ["teaching", "teacher", "technology", "ite"];

        private static readonly string[] IbeKeywords =
            ["business", "entrepreneurship", "ibe"];

        /// <summary>
        /// Account program check: <see cref="ProceedingsTemplate.General"/> when
        /// ANY group member's institute matches ITE or IBE keywords, otherwise
        /// <see cref="ProceedingsTemplate.Ics"/> (ICS and unknown institutes keep
        /// the department's 10-section form).
        /// </summary>
        private static ProceedingsTemplate ClassifyTemplate(IReadOnlyCollection<Student> students)
        {
            foreach (var student in students)
            {
                var institute = student.Institute?.Trim();
                if (string.IsNullOrEmpty(institute)) continue;

                var value = institute.ToLowerInvariant();
                if (IteKeywords.Any(k => value.Contains(k, StringComparison.Ordinal))
                    || IbeKeywords.Any(k => value.Contains(k, StringComparison.Ordinal)))
                {
                    return ProceedingsTemplate.General;
                }
            }

            return ProceedingsTemplate.Ics;
        }

        /// <summary>One student's "3-A" (Year Level + Section) label.</summary>
        private static string SectionYearLabel(Student student)
        {
            var year = student.YearLevel?.ToString() ?? string.Empty;
            var section = student.Section != '\0' ? student.Section.ToString() : string.Empty;

            if (year.Length == 0) return section;
            return section.Length == 0 ? $"Year {year}" : $"{year}-{section}";
        }
    }
}
