using Mapster;
using Microsoft.EntityFrameworkCore;
using server.Data;
using server.Models.DTOs.Thesis;
using server.Models.Entities;
using server.Repositories.Interfaces;

namespace server.Repositories
{
    public class ThesisRepository : IThesisRepository
    {
        private readonly AppDbContext _db;

        // Academic-program codes → substrings matched (case-insensitively,
        // via LOWER(...).Contains) against the research group leader's
        // Institute. Stored institute values are full names and vary slightly
        // across sources ("Institute of Computing Studies", "Institute of
        // Teacher Education", …), so matching is keyword-based — the same
        // strategy the frontends use for institute chip colors. Bare
        // "education" is intentionally NOT an ITE keyword: it would collide
        // with "Institute of Business Education".
        private static readonly IReadOnlyDictionary<string, string[]> ProgramKeywords =
            new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
            {
                ["ICS"] = ["computing", "computer", "ics"],
                ["IBE"] = ["business", "entrepreneurship", "ibe"],
                ["ITE"] = ["teaching", "teacher", "technology", "ite"],
            };

        public ThesisRepository(AppDbContext db)
        {
            _db = db;
        }

        /// <summary>
        /// The one visibility rule for every catalog read (list, exact search,
        /// semantic-search hydration, direct view). Null caller = internal
        /// server call (analytics, ingestion) → no filtering.
        ///
        ///  1. Faculty-submitted theses (GroupId is null AND the uploader sits
        ///     in the Faculties table) are Admin- or owner-only. Admin archival
        ///     uploads also have GroupId null but their uploader is an Admin,
        ///     so they stay public. Implemented as a NOT EXISTS-style subquery
        ///     over the Faculties table so it translates in one SQL statement.
        ///  2. Student / Faculty callers only see published (Indexed) rows —
        ///     except their own submission, so they can keep tracking it.
        ///     A Faculty member who sits on a defense panel also sees that
        ///     group's thesis (Scheduled/under review), which is what they
        ///     review before the proceedings.
        ///     Panelist / Guest reviewers see the published catalog plus any
        ///     thesis whose defense they are assigned to (PanelistSchedule).
        ///     ProgramHead sees every status but is not exempt from rule 1.
        /// </summary>
        private IQueryable<Thesis> ApplyVisibility(IQueryable<Thesis> query, ThesisCaller? caller)
        {
            if (caller is null) return query;

            query = query.Where(t =>
                caller.IsAdmin ||
                t.UploadedById == caller.Id ||
                t.GroupId != null ||
                !_db.Faculties.Any(f => f.Id == t.UploadedById));

            if (caller.IsStudent)
            {
                query = query.Where(t =>
                    t.Status == "Indexed" ||
                    t.PineconeStatus == "Indexed" ||
                    (t.ResearchGroup != null &&
                     t.ResearchGroup.Students.Any(student => student.Id == caller.Id)));
            }
            else if (caller.IsFaculty)
            {
                // Own uploads, the published catalog, every defense this
                // faculty member sits on, and the groups they advise (draft
                // manuscripts are reviewed before the defense).
                query = query.Where(t =>
                    t.Status == "Indexed" ||
                    t.PineconeStatus == "Indexed" ||
                    t.UploadedById == caller.Id ||
                    (t.ResearchGroup != null &&
                     (t.ResearchGroup.AdviserId == caller.Id ||
                      t.ResearchGroup.Schedules.Any(schedule =>
                          schedule.Panelists.Any(panelist => panelist.PanelistId == caller.Id)))));
            }
            else if (caller.IsReviewer)
            {
                // Review-only accounts (internal panelist / guest) browse the
                // published catalog, plus the group they sit on the panel for.
                query = query.Where(t =>
                    t.Status == "Indexed" ||
                    t.PineconeStatus == "Indexed" ||
                    (t.ResearchGroup != null &&
                     t.ResearchGroup.Schedules.Any(schedule =>
                         schedule.Panelists.Any(panelist => panelist.PanelistId == caller.Id))));
            }

            return query;
        }

        public async Task<IEnumerable<Thesis>> GetFirst20ThesisAsync(
            string? program = null,
            ThesisCaller? caller = null)
            => await GetCatalogAsync(new ThesisCatalogFilter(program, null), 0, 10, caller);

        private IQueryable<Thesis> CatalogQuery() => _db.Theses
            .Include(t => t.ResearchGroup).ThenInclude(rg => rg!.Schedules)
            .Include(t => t.ResearchGroup).ThenInclude(rg => rg!.Leader)
            .Include(t => t.ResearchGroup).ThenInclude(rg => rg!.Students)
            .AsNoTracking();

        private static IQueryable<Thesis> ApplyCatalogFilter(IQueryable<Thesis> query, ThesisCatalogFilter? filter)
        {
            if (filter?.Program?.Trim() is { Length: > 0 } program &&
                ProgramKeywords.TryGetValue(program, out var keywords))
            {
                // Null guards above are not visible inside the lambda for the
                // compiler; '!' is erased before the expression tree is built,
                // so EF translation is unaffected.
                query = query.Where(t =>
                    t.ResearchGroup != null &&
                    t.ResearchGroup.Leader != null &&
                    t.ResearchGroup.Leader.Institute != null &&
                    keywords.Any(k => t.ResearchGroup!.Leader!.Institute!.ToLower().Contains(k)));
            }

            if (filter?.Status?.Trim().ToLowerInvariant() is { Length: > 0 } status &&
                status is not ("none" or "all"))
            {
                string[] statuses = status switch
                {
                    "indexed" or "published" => ["indexed", "published"],
                    "revision" or "for revision" => ["revision", "for revision"],
                    _ => [status],
                };
                query = query.Where(t => statuses.Contains((t.Status ?? "Pending").Trim().ToLower()));
            }

            return query;
        }

        public async Task<IReadOnlyList<Thesis>> GetCatalogAsync(
            ThesisCatalogFilter filter,
            int skip,
            int take,
            ThesisCaller? caller,
            CancellationToken cancellationToken = default)
        {
            return await ApplyCatalogFilter(ApplyVisibility(CatalogQuery(), caller), filter)
                .OrderBy(t => t.SubmittedAt)
                .ThenBy(t => t.Id)
                .Skip(skip)
                .Take(take)
                .ToListAsync(cancellationToken);
        }
        public async Task<Thesis?> GetThesisByIdAsync(Guid id)
            // FindAsync would return the row without its navigations, so
            // ThesisResponseDto.Institute / ScheduledAt / Authors would all come
            // back empty on GET /thesis/{id}. Load the graph the response needs.
            => await _db.Theses
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Schedules)
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Leader)
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Students)
                .AsNoTracking()
                .FirstOrDefaultAsync(t => t.Id == id);

        public async Task<IEnumerable<Thesis>> GetSchedulableThesesAsync()
        {
            // Pending + Revision ("For Revision" in the UI) submissions — both
            // still need a defense. "Revision" is the stored value set by
            // UpdateStatusAsync; "For Revision" is tolerated as a legacy/alias
            // value. For-Revision rows stay listed even when the group already
            // owns a schedule (see the loop below) so it can be re-booked.
            var schedulableStatuses = new[] { "Pending", "Revision", "For Revision" };
            var candidates = await _db.Theses
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Schedules)
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Leader)
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Students)
                .AsNoTracking()
                .Where(t => schedulableStatuses.Contains(t.Status!))
                .ToListAsync();
            if (candidates.Count == 0) return [];

            // Legacy rows have no Thesis.GroupId — resolve the group through
            // the uploader student (the Leader who submitted the thesis).
            var uploaderIds = candidates
                .Where(t => t.ResearchGroup is null && !string.IsNullOrWhiteSpace(t.UploadedById))
                .Select(t => t.UploadedById)
                .Distinct()
                .ToList();

            var uploaderGroups = new Dictionary<string, Guid>();
            if (uploaderIds.Count > 0)
            {
                uploaderGroups = await _db.Students
                    .AsNoTracking()
                    .Where(s => uploaderIds.Contains(s.Id) && s.GroupId != null)
                    .Select(s => new { s.Id, GroupId = s.GroupId!.Value })
                    .ToDictionaryAsync(x => x.Id, x => x.GroupId);
            }

            // Groups already loaded through the navigation + any fallback groups.
            var groups = candidates
                .Select(t => t.ResearchGroup)
                .Where(rg => rg is not null)
                .Cast<ResearchGroup>()
                .GroupBy(rg => rg.Id)
                .ToDictionary(g => g.Key, g => g.First());

            var missingGroupIds = candidates
                .Where(t => t.ResearchGroup is null)
                .Select(t => t.GroupId
                    ?? (uploaderGroups.TryGetValue(t.UploadedById, out var fallback) ? fallback : (Guid?)null))
                .Where(id => id.HasValue)
                .Select(id => id!.Value)
                .Distinct()
                .Where(id => !groups.ContainsKey(id))
                .ToList();

            if (missingGroupIds.Count > 0)
            {
                var loadedGroups = await _db.ResearchGroups
                    .Include(rg => rg.Schedules)
                    .Include(rg => rg.Leader)
                    .Include(rg => rg.Students)
                    .AsNoTracking()
                    .Where(rg => missingGroupIds.Contains(rg.Id))
                    .ToListAsync();
                foreach (var group in loadedGroups) groups[group.Id] = group;
            }

            var result = new List<Thesis>();
            foreach (var thesis in candidates)
            {
                var groupId = thesis.GroupId
                    ?? (uploaderGroups.TryGetValue(thesis.UploadedById, out var fallbackId)
                        ? fallbackId
                        : (Guid?)null);
                if (groupId is not Guid resolvedId) continue;
                if (!groups.TryGetValue(resolvedId, out var group)) continue;

                // One schedule per group (CreateSchedule would 409). Exception:
                // a For-Revision thesis keeps its place in the rail even when
                // the group is already booked — the defense has to be re-held
                // after the revisions, and a drop replaces that booking.
                var isRevision =
                    string.Equals(thesis.Status?.Trim(), "Revision", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(thesis.Status?.Trim(), "For Revision", StringComparison.OrdinalIgnoreCase);
                if (group.Schedules.Count > 0 && !isRevision) continue;

                // Attach the resolved group so the DTO mapping reads Leader /
                // Institute / Authors / Schedules without a second round-trip.
                thesis.GroupId = resolvedId;
                thesis.ResearchGroup = group;
                result.Add(thesis);
            }

            // One card per group even if legacy data holds more than one
            // schedulable thesis for the same group.
            return result
                .GroupBy(t => t.GroupId)
                .Select(g => g.First())
                .OrderBy(t => t.SubmittedAt ?? DateTime.MaxValue)
                .ToList();
        }

        public async Task<Thesis?> GetByGroupIdAsync(Guid groupId)
            // Same loaded graph as GetThesisByIdAsync — powers GET /thesis/my.
            => await _db.Theses
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Schedules)
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Leader)
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Students)
                .AsNoTracking()
                .FirstOrDefaultAsync(t => t.GroupId == groupId);

        public async Task<Thesis?> GetLatestByUploadedByIdAsync(string uploadedById)
            // Same loaded graph as GetByGroupIdAsync — powers GET /thesis/my
            // for faculty, whose submissions carry no research group.
            => await _db.Theses
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Schedules)
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Leader)
                .Include(t => t.ResearchGroup)
                    .ThenInclude(rg => rg!.Students)
                .AsNoTracking()
                .Where(t => t.UploadedById == uploadedById)
                .OrderByDescending(t => t.SubmittedAt)
                .FirstOrDefaultAsync();

        /// <summary>
        /// Exact-match (LIKE) search over titles and abstracts. LIKE
        /// wildcards inside the term are escaped so user input is matched
        /// literally. The result set is intentionally small (agent tool use).
        /// Restricted to indexed theses: this feeds the chat agent's
        /// keyword_search tool, so drafts/failed rows must not leak their
        /// titles or abstracts to any authenticated student (mirrors the
        /// Status filters on the catalog queries above and below).
        /// </summary>
        public async Task<IReadOnlyList<Thesis>> SearchByKeywordAsync(string term, int limit, CancellationToken cancellationToken = default)
        {
            var escaped = term
                .Replace("[", "[[]")
                .Replace("%", "[%]")
                .Replace("_", "[_]");
            var pattern = $"%{escaped}%";

            return await IndexedChatCatalog()
                .Where(t => EF.Functions.Like(t.Title!, pattern) || EF.Functions.Like(t.Abstract!, pattern))
                .OrderByDescending(t => t.SubmittedAt)
                .Take(Math.Clamp(limit, 1, 10))
                .ToListAsync(cancellationToken);
        }

        public async Task<IReadOnlyList<Thesis>> FindIndexedByTitleAsync(string title, CancellationToken cancellationToken = default)
        {
            var normalized = title.Trim().ToLowerInvariant();
            if (normalized.Length == 0) return [];

            return await IndexedChatCatalog()
                .Where(t => t.Title != null && t.Title.Trim().ToLower() == normalized)
                .OrderBy(t => t.Id)
                .Take(2)
                .ToListAsync(cancellationToken);
        }

        public Task<Thesis?> FindIndexedByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
            IndexedChatCatalog().SingleOrDefaultAsync(t => t.Id == id, cancellationToken);

        // Chat lookups have no special reviewer/admin visibility. Use only
        // indexed rows that are visible to ordinary repository readers.
        private IQueryable<Thesis> IndexedChatCatalog() => _db.Theses.AsNoTracking()
            .Where(t => (t.Status == "Indexed" || t.PineconeStatus == "Indexed") &&
                (t.GroupId != null || !_db.Faculties.Any(f => f.Id == t.UploadedById)));

        public async Task<bool> CanViewAsync(Guid id, ThesisCaller? caller)
            => await ApplyVisibility(_db.Theses.AsNoTracking(), caller)
                .AnyAsync(t => t.Id == id);

        /// <summary>
        /// Dashboard aggregate: EF groups by Status and returns one row per
        /// distinct value — no thesis entities are materialized. The buckets
        /// are normalized case-insensitively because the Status column is free
        /// text ("Pending", "Revision", "Indexed", … legacy "Under Review").
        /// </summary>
        public async Task<ThesisCountsDto> GetCountsAsync(ThesisCaller? caller)
        {
            var query = ApplyVisibility(_db.Theses.AsNoTracking(), caller);

            var grouped = await query
                .GroupBy(t => new { t.Status, Year = t.IndexedAt.HasValue ? t.IndexedAt.Value.Year : (int?)null })
                .Select(g => new { g.Key.Status, g.Key.Year, Count = g.Count() })
                .ToListAsync();

            var counts = new ThesisCountsDto
            {
                Total = grouped.Sum(item => item.Count),
            };

            var indexedByYear = new Dictionary<int, int>();
            foreach (var item in grouped)
            {
                switch ((item.Status ?? "Pending").Trim().ToLowerInvariant())
                {
                    case "pending": counts.Pending += item.Count; break;
                    case "under review":
                    case "underreview": counts.UnderReview += item.Count; break;
                    case "revision":
                    case "for revision": counts.Revision += item.Count; break;
                    case "approved": counts.Approved += item.Count; break;
                    case "scheduled": counts.Scheduled += item.Count; break;
                    case "indexed":
                    case "published":
                        counts.Indexed += item.Count;
                        if (item.Year is int year)
                            indexedByYear[year] = indexedByYear.GetValueOrDefault(year) + item.Count;
                        break;
                    case "rejected": counts.Rejected += item.Count; break;
                    // Null status falls into the Pending bucket above, matching
                    // the entity default and the client's status mapping.
                    default: counts.Other += item.Count; break;
                }
            }

            counts.AwaitingReview = counts.Pending + counts.UnderReview + counts.Revision;
            counts.ApprovedOrScheduled = counts.Approved + counts.Scheduled;
            counts.IndexedByYear = indexedByYear.OrderBy(item => item.Key)
                .Select(item => new ThesisIndexedYearDto(item.Key, item.Value)).ToList();
            return counts;
        }

        /// <summary>
        /// Batched submitter-role resolution for the SubmitterRole badge —
        /// "Faculty" when the uploader sits in the Faculties table, "Admin" in
        /// Admins, otherwise "Student". Faculty wins the tie so the badge always
        /// agrees with the visibility filter in ApplyVisibility. No schema
        /// change: the role is derived at read time.
        /// </summary>
        public async Task<IReadOnlyDictionary<string, string>> ResolveSubmitterRolesAsync(
            IReadOnlyCollection<string> uploadedByIds)
        {
            var ids = uploadedByIds
                .Where(id => !string.IsNullOrWhiteSpace(id))
                .Distinct()
                .ToList();
            if (ids.Count == 0) return new Dictionary<string, string>();

            var facultyIds = await _db.Faculties
                .Where(f => ids.Contains(f.Id))
                .Select(f => f.Id)
                .ToListAsync();
            var adminIds = await _db.Admins
                .Where(a => ids.Contains(a.Id))
                .Select(a => a.Id)
                .ToListAsync();

            var roles = ids.ToDictionary(id => id, _ => "Student", StringComparer.Ordinal);
            foreach (var id in adminIds) roles[id] = "Admin";
            foreach (var id in facultyIds) roles[id] = "Faculty";
            return roles;
        }

        public async Task<IReadOnlyList<Thesis>> SearchCatalogAsync(
            string term,
            int limit,
            ThesisCaller? caller,
            CancellationToken cancellationToken = default,
            ThesisCatalogFilter? filter = null)
        {
            var normalizedTerm = term.Trim().ToLower();
            var terms = normalizedTerm.Split(' ', StringSplitOptions.RemoveEmptyEntries).Distinct().ToArray();
            var query = ApplyCatalogFilter(ApplyVisibility(CatalogQuery(), caller), filter);

            query = query.Where(t => terms.Any(keyword =>
                (t.Title ?? "").ToLower().Contains(keyword) ||
                (t.Abstract ?? "").ToLower().Contains(keyword) ||
                (t.ResearchGroup != null && t.ResearchGroup.Students.Any(student =>
                    ((student.FirstName ?? "") + " " + (student.LastName ?? ""))
                        .ToLower().Contains(keyword)))));

            return await query
                .OrderByDescending(t => (t.Title ?? "").ToLower() == normalizedTerm)
                .ThenByDescending(t => (t.Title ?? "").ToLower().StartsWith(normalizedTerm))
                .ThenByDescending(t => (t.Title ?? "").ToLower().Contains(normalizedTerm))
                .ThenByDescending(t => t.ResearchGroup != null && t.ResearchGroup.Students.Any(student =>
                    ((student.FirstName ?? "") + " " + (student.LastName ?? ""))
                        .ToLower().Contains(normalizedTerm)))
                .ThenByDescending(t => t.SubmittedAt)
                .Take(Math.Clamp(limit, 1, 10))
                .ToListAsync(cancellationToken);
        }

        public async Task<IReadOnlyList<Thesis>> GetThesesByIdsAsync(
            IReadOnlyCollection<Guid> thesisIds,
            ThesisCaller? caller,
            CancellationToken cancellationToken = default,
            ThesisCatalogFilter? filter = null)
        {
            if (thesisIds.Count == 0) return [];

            var query = ApplyCatalogFilter(
                ApplyVisibility(CatalogQuery().Where(t => thesisIds.Contains(t.Id)), caller), filter);

            return await query.ToListAsync(cancellationToken);
        }

        public async Task<Thesis> SubmitAsync(Thesis submitThesis)
        {
            var existing = await _db.Theses
                .Where(t => t.Title == submitThesis.Title)
                .FirstOrDefaultAsync();
            if (existing != null)
                throw new InvalidOperationException($"A thesis with Title: {submitThesis.Title} Already exists");

            await _db.Theses.AddAsync(submitThesis);
            await _db.SaveChangesAsync();
            return submitThesis;


        }

        public async Task<bool> ExistsByGroupIdAsync(Guid groupId)
        {
            return await _db.Theses
            .AnyAsync(t => t.GroupId == groupId);
        }

        public async Task<bool> UpdateDetailsAsync(Guid id, Thesis updatedThesis)
        {

            var existing = await _db.Theses.FindAsync(id);
            if (existing == null) return false;

            if (updatedThesis.Title is not null)
                existing.Title = updatedThesis.Title;
            if (updatedThesis.Abstract is not null)
                existing.Abstract = updatedThesis.Abstract;
            if (updatedThesis.FilePath is not null)
                existing.FilePath = updatedThesis.FilePath;

            existing.UpdatedAt = DateTime.UtcNow;
            
            await _db.SaveChangesAsync();

            return true;
        }



        public async Task<bool> UpdateStatusAsync(Guid id, Thesis updateThesis)
        {
            var existing = await _db.Theses.FindAsync(id);
            if (existing == null) return false;

            existing.Status = updateThesis.Status;
            existing.UpdatedAt = DateTime.UtcNow;

            switch(updateThesis.Status)
            {
                case "Under Review":
                    existing.ReviewedAt = DateTime.UtcNow;
                    break;
                case "Approved":
                    existing.ApprovedAt = DateTime.UtcNow;
                    break;
                case "Rejected":
                    existing.RejectedAt = DateTime.UtcNow;
                    // Rejected/Revision pull the thesis back out of the
                    // published index — clear the sticky flag (never reset
                    // before this) so catalog visibility, keyword search and
                    // the chat agent stop treating it as indexed. IndexedAt
                    // stays as the historical "was published at" stamp, and
                    // re-approving re-ingests and re-stamps the flag.
                    existing.PineconeStatus = "None";
                    break;
                case "Revision":
                case "For Revision":
                    // Stamp the revision stage. Schedule deletion rebuilds the
                    // pre-schedule status from these stamps; without this one a
                    // For-Revision thesis reverted to "Rejected" (its only
                    // stamp) instead of returning to the pending rail.
                    existing.RevisionAt = DateTime.UtcNow;
                    existing.PineconeStatus = "None";
                    break;
                case "Indexed":
                    existing.IndexedAt = DateTime.UtcNow;
                    // Vectors are what "Indexed" means — keep the dedicated
                    // flag in sync (admin auto-index and desktop ingest both
                    // land here through UpdateStatusAsync).
                    existing.PineconeStatus = "Indexed";
                    break;
            }

            await _db.SaveChangesAsync();
            return true;
        }

        public async Task<bool> SetAuthorsWithheldAsync(Guid id, bool authorsWithheld)
        {
            var existing = await _db.Theses.FindAsync(id);
            if (existing == null) return false;

            existing.AuthorsWithheld = authorsWithheld;
            existing.UpdatedAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();
            return true;
        }

        public async Task<bool> DeleteThesisAsync(Guid id)
        {
            var existing = await _db.Theses.FindAsync(id);
            if (existing == null) return false;

            _db.Theses.Remove(existing);
            await _db.SaveChangesAsync();
            return true;
        }
    }
}
