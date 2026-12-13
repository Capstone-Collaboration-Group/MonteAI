using server.Models.DTOs.Thesis;
using server.Models.Entities;

// server/Repositories/Interfaces/IThesisRepository.cs
//
// Data access contract for the Azure SQL Theses table.

namespace server.Repositories.Interfaces
{
    public interface IThesisRepository
    {
        /// <param name="program">Optional academic-program filter (ICS / IBE /
        /// ITE). Matched case-insensitively against the research group leader's
        /// institute via keyword; null / unknown returns unfiltered.</param>
        /// <param name="caller">Authenticated caller — applies the shared
        /// visibility filter (see ThesisRepository.ApplyVisibility). Null =
        /// internal call, unfiltered.</param>
        Task<IEnumerable<Thesis>> GetFirst20ThesisAsync(
            string? program = null,
            ThesisCaller? caller = null);

        Task<IReadOnlyList<Thesis>> GetCatalogAsync(
            ThesisCatalogFilter filter,
            int skip,
            int take,
            ThesisCaller? caller,
            CancellationToken cancellationToken = default);

        /// <summary>
        /// Whether <paramref name="caller"/> may see this thesis at all — the
        /// single-thesis form of the shared visibility filter. Used to 404
        /// hidden rows on direct view / versions / download endpoints.
        /// </summary>
        Task<bool> CanViewAsync(Guid id, ThesisCaller? caller);

        /// <summary>
        /// Aggregate status counts for the dashboard — ONE grouped query, no
        /// thesis rows loaded. Applies the same visibility filter as the list
        /// endpoints (null caller = internal call, unfiltered).
        /// </summary>
        Task<ThesisCountsDto> GetCountsAsync(ThesisCaller? caller);

        /// <summary>
        /// Maps uploader ids → "Student" | "Faculty" | "Admin" for the
        /// SubmitterRole badge. Resolved at read time from the role tables;
        /// unknown ids default to "Student".
        /// </summary>
        Task<IReadOnlyDictionary<string, string>> ResolveSubmitterRolesAsync(
            IReadOnlyCollection<string> uploadedByIds);

        Task<Thesis?> GetThesisByIdAsync(Guid id);

        /// <summary>
        /// The thesis owned by a research group (a group may own at most one —
        /// enforced in SubmitAsync). Loads the same graph as
        /// GetThesisByIdAsync so Authors / Institute / ScheduledAt map correctly.
        /// </summary>
        Task<Thesis?> GetByGroupIdAsync(Guid groupId);

        /// <summary>
        /// Pending / Revision ("For Revision") theses whose research group can
        /// still be booked for a defense. Pending rows drop out once their group
        /// has a schedule; For-Revision rows stay in the rail even when the
        /// group is already booked, so the defense can be re-scheduled after
        /// the revisions (the DTO carries the booking a drop would replace).
        /// The group resolves from <see cref="Thesis.GroupId"/>, falling back to
        /// the uploader student's group for legacy rows submitted before
        /// GroupId was set. Loads the same graph as GetByGroupIdAsync
        /// (Schedules / Leader / Students) so the schedulable DTO can render
        /// without extra queries. Ordered by submission date.
        /// </summary>
        Task<IEnumerable<Thesis>> GetSchedulableThesesAsync();

        // Faculty submissions have no research group (GroupId is null) — this
        // powers GET /thesis/my for a faculty account's own manuscript.
        Task<Thesis?> GetLatestByUploadedByIdAsync(string uploadedById);

        /// <summary>
        /// Exact-match (LIKE) search over thesis titles and abstracts — the
        /// keyword half of the agent's hybrid retrieval. Used by the
        /// keyword_search tool for acronyms and exact terms that dense
        /// embeddings tend to miss.
        /// </summary>
        Task<IReadOnlyList<Thesis>> SearchByKeywordAsync(string term, int limit, CancellationToken cancellationToken = default);

        /// <summary>Exact, case-insensitive title lookup for indexed records. Two hits indicate ambiguity.</summary>
        Task<IReadOnlyList<Thesis>> FindIndexedByTitleAsync(string title, CancellationToken cancellationToken = default);
        Task<Thesis?> FindIndexedByIdAsync(Guid id, CancellationToken cancellationToken = default);
        Task<IReadOnlyList<Thesis>> SearchCatalogAsync(
            string term,
            int limit,
            ThesisCaller? caller,
            CancellationToken cancellationToken = default,
            ThesisCatalogFilter? filter = null);
        Task<IReadOnlyList<Thesis>> GetThesesByIdsAsync(
            IReadOnlyCollection<Guid> thesisIds,
            ThesisCaller? caller,
            CancellationToken cancellationToken = default,
            ThesisCatalogFilter? filter = null);

        Task<Thesis> SubmitAsync(Thesis thesis);

        Task<bool> ExistsByGroupIdAsync(Guid groupId);

        Task<bool> UpdateDetailsAsync(Guid id, Thesis thesis);

        Task<bool> UpdateStatusAsync(Guid id, Thesis updateStatusDto);

        /// <summary>
        /// Persists the per-thesis author-name withholding flag. Kept separate
        /// from UpdateDetailsAsync so an author-consent change can never be
        /// confused with a catalog edit (and vice versa).
        /// </summary>
        Task<bool> SetAuthorsWithheldAsync(Guid id, bool authorsWithheld);

        Task<bool> DeleteThesisAsync(Guid id);


    }
}
