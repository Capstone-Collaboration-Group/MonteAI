using server.Models.DTOs.Thesis;
using server.Models.Entities;

namespace server.Services.Interfaces
{
    public interface IThesisService
    {
        /// <param name="program">Optional academic-program filter (ICS / IBE /
        /// ITE) forwarded to the repository. Null / unknown returns unfiltered.</param>
        /// <param name="caller">Authenticated caller — applies the shared
        /// visibility filter (faculty theses Admin/owner-only; Student/Faculty
        /// see published rows + their own). Null = internal call, unfiltered.</param>
        Task<IEnumerable<ThesisResponseDto>> GetFirst20ThesisAsync(
            string? program = null,
            ThesisCaller? caller = null);
        Task<ThesisCatalogPageDto> GetCatalogPageAsync(
            ThesisCatalogFilter filter,
            int page,
            ThesisCaller caller,
            CancellationToken cancellationToken = default);
        Task<IReadOnlyList<ThesisResponseDto>> SearchAsync(
            string query,
            bool semantic,
            ThesisCaller? caller,
            CancellationToken cancellationToken = default,
            ThesisCatalogFilter? filter = null);

        /// <param name="caller">When provided, hidden rows (visibility filter)
        /// resolve to null → the endpoint 404s instead of leaking existence.</param>
        Task<ThesisResponseDto?> GetByIdAsync(Guid id, ThesisCaller? caller = null);

        /// <summary>
        /// Dashboard aggregate counts (total / awaiting review / approved or
        /// scheduled / indexed …) — one grouped SQL query, no thesis rows.
        /// </summary>
        Task<ThesisCountsDto> GetCountsAsync(ThesisCaller? caller);

        /// <summary>
        /// Single-thesis form of the shared visibility filter — gate versions /
        /// download-url endpoints on it so hidden theses can't be probed by id.
        /// </summary>
        Task<bool> CanViewAsync(Guid thesisId, ThesisCaller? caller);

        /// <summary>
        /// The thesis submitted by the caller's research group — powers the
        /// /submit page. Null when the caller isn't a student, has no group,
        /// or the group hasn't submitted yet (client renders its empty state).
        /// Faculty have no group: when <paramref name="isFaculty"/> is true the
        /// latest thesis they uploaded themselves is returned instead.
        /// </summary>
        Task<ThesisResponseDto?> GetMyThesisAsync(string callerId, bool isFaculty = false);

        /// <summary>
        /// Pending submissions whose research group has no schedule yet — the
        /// drag-and-drop scheduling panel's data source. "For Revision"
        /// submissions are excluded. Admin/ProgramHead only (enforced at the
        /// controller).
        /// </summary>
        Task<IReadOnlyList<SchedulableThesisDto>> GetSchedulableAsync();

        /// <param name="isFaculty">Faculty submit their own manuscript — no
        /// research group, leadership or year-level gate applies.</param>
        Task<ThesisResponseDto> SubmitAsync(SubmitThesisDto submitDto, string uploaderId, bool isAdmin = false, bool isFaculty = false);

        /// <summary>
        /// METADATA-ONLY ingestion (POST /thesis/ingest): resolves authors/
        /// year/abstract server-side, deletes any previous vectors for the
        /// thesis, upserts the single metadata vector, and marks the row
        /// Approved → Indexed. Returns "Indexed" or "Failed".
        /// </summary>
        Task<IngestThesisResponseDto> IngestAsync(IngestThesisDto dto);

        Task<string?> GetDownloadUrlAsync(Guid thesisId);
        Task<bool> UpdateDetailsAsync(Guid id, UpdateThesisDto updateThesisdto, string callerId, bool isAdmin, bool isFaculty = false);

        Task<bool> UpdateStatusAsync(Guid id, UpdateThesisStatusDto updateStatusDto);

        /// <summary>
        /// Admin author-visibility toggle. Persists the per-thesis flag and
        /// refreshes the metadata vector when the thesis is already indexed,
        /// so names leave Pinecone on the same request. False = unknown id.
        /// </summary>
        Task<bool> SetAuthorsWithheldAsync(Guid id, bool authorsWithheld);

        Task<bool> DeleteAsync(Guid id);

        // ThesisVersion services

        Task<IEnumerable<ThesisVersionResponseDto>> GetByVersionsAsync(Guid thesisId);

        Task<ThesisVersionResponseDto?> GetByVersionIdAsync(Guid versionId);

        Task<ThesisVersionResponseDto?> GetLatestThesisIdAsync(Guid thesisId);

        Task<int> GetNextVersionNumber(Guid thesisId);

        /// <param name="isFaculty">Faculty revise a thesis they uploaded
        /// themselves instead of one owned by a research group.</param>
        Task<bool> CreateThesisVersion(CreateThesisVersionDto thesisVersionDto, string uploadedById, bool isFaculty = false);

        Task<bool> DeleteThesisVersion(Guid thesisId, string callerId, bool isAdmin);

        /// <summary>
        /// Deletes ONE version of a thesis. Only the LATEST version may be
        /// deleted (flow 3→2→1); deleting the final remaining version removes
        /// the whole thesis (SQL row, blobs, vectors, abstract doc, annotations).
        /// Throws UnauthorizedAccessException (not group leader),
        /// KeyNotFoundException (unknown thesis/version), or
        /// InvalidOperationException (version is not the latest).
        /// </summary>
        Task<bool> DeleteThesisVersionById(Guid thesisId, Guid versionId, string callerId, bool isAdmin);


    }
}
