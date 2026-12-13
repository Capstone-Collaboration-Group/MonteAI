// server/Services/Theses/ThesisMetadataResolver.cs
//
// The single authority for "who wrote this thesis and when" — used twice:
//
//   INGEST (ThesisService.IngestAsync): the server-side metadata resolution
//   replaces the old desktop title-page extraction, so the one metadata
//   vector per thesis always lands with authors + year already embedded
//   ("Authors: …" header) and stored (metadata["authors"] /
//   ["publication_year"]).
//
//   READ (AgentToolbox, MonteAiAgentService, DeterministicResponder): fills
//   citations whose vectors predate that fix, so the synthesizer gets
//   "Author(s): Dela Cruz | Year: 2024" instead of "Unknown | n.d." and can
//   write "According to Dela Cruz et al. (2024)… [Source 1]" as the prompt
//   already instructs.
//
// Scoped with a per-request source memo: enriching several citations for the
// same thesis (or the toolbox + the final merged list) hits SQL/Firestore
// once. Failures degrade to null — retrieval must never break over metadata.

using server.Models.DTOs.ChatMessage;
using server.Models.Retrieval;
using server.Repositories.Interfaces;
using server.Services.Interfaces;

namespace server.Services.Theses
{
    public class ThesisMetadataResolver : IThesisMetadataResolver
    {
        // Bound on distinct thesis lookups per EnrichAsync call — retrieval
        // can return 100 chunks across two namespaces; the tail matches are
        // rarely cited, so resolving the strongest ids is enough.
        private const int MaxResolvePerCall = 15;

        private readonly IThesisRepository _thesisRepo;
        private readonly IThesisAbstractService _abstractService;
        private readonly ILogger<ThesisMetadataResolver> _logger;

        // Source lookups (SQL + Firestore) memoized for this scope. Keyed by
        // thesis id only — preferred values are applied AFTER the cache, so
        // ingest-time and read-time calls share entries safely.
        private readonly Dictionary<Guid, SourceMetadata> _sourceCache = new();

        public ThesisMetadataResolver(
            IThesisRepository thesisRepo,
            IThesisAbstractService abstractService,
            ILogger<ThesisMetadataResolver> logger)
        {
            _thesisRepo = thesisRepo;
            _abstractService = abstractService;
            _logger = logger;
        }

        // Everything the stores know, independent of any caller preference.
        private sealed record SourceMetadata(
            string? FirestoreAuthors,
            string? FirestoreYear,
            string? GroupAuthors,
            string? SubmittedYear,
            bool AuthorsWithheld);

        public async Task<ResolvedThesisMetadata> ResolveAsync(
            Guid thesisId,
            string? preferredAuthors = null,
            string? preferredPublicationYear = null,
            CancellationToken cancellationToken = default)
        {
            var preferred = NotEmpty(preferredAuthors);
            var preferredYear = NotEmpty(preferredPublicationYear);

            // Withholding is a POLICY, not a missing value: it wins over every
            // source, including a preferred value supplied by a caller (an
            // admin edit or a re-ingest must never re-introduce the names).
            // The lookup is memoized per scope, so this costs nothing extra.
            var source = await GetSourcesAsync(thesisId, cancellationToken);

            if (source.AuthorsWithheld)
            {
                return new ResolvedThesisMetadata(
                    null,
                    preferredYear ?? source.FirestoreYear ?? source.SubmittedYear,
                    AuthorsWithheld: true);
            }

            // Fast path: both supplied — no further resolution needed.
            if (preferred is not null && preferredYear is not null)
                return new ResolvedThesisMetadata(preferred, preferredYear);

            return new ResolvedThesisMetadata(
                preferred ?? source.FirestoreAuthors ?? source.GroupAuthors,
                preferredYear ?? source.FirestoreYear ?? source.SubmittedYear);
        }

        public async Task<ResolvedThesisMetadata> ResolveBibliographicAsync(Guid thesisId, CancellationToken cancellationToken = default)
        {
            var source = await GetSourcesAsync(thesisId, cancellationToken);
            var year = NotEmpty(source.FirestoreYear);
            var validYear = year is { Length: 4 } && int.TryParse(year, out var value) && value is >= 1900 and <= 2099 ? year : null;
            return new ResolvedThesisMetadata(
                source.AuthorsWithheld ? null : source.FirestoreAuthors ?? source.GroupAuthors,
                validYear,
                source.AuthorsWithheld);
        }

        public async Task EnrichAsync(List<Chunk> chunks, CancellationToken cancellationToken = default)
        {
            if (chunks.Count == 0) return;

            // Policy invariant: a withheld chunk never carries authors, even
            // when it came from an older vector that still stored them.
            for (var i = 0; i < chunks.Count; i++)
            {
                if (chunks[i].AuthorsWithheld && chunks[i].Authors is not null)
                    chunks[i] = chunks[i] with { Authors = null };
            }

            // MissingIds is a lazy iterator over `chunks`; the loop below
            // replaces list elements (chunks[i] = …), which would invalidate
            // a live enumerator. Materialize first.
            foreach (var id in MissingIds(chunks.Select(c => (c.ThesisId, NeedYear(c.Authors, c.PublicationYear), c.AuthorsWithheld))).ToList())
            {
                var resolved = await ResolveAsync(id, cancellationToken: cancellationToken);

                for (var i = 0; i < chunks.Count; i++)
                {
                    var chunk = chunks[i];
                    if (!string.Equals(chunk.ThesisId, id.ToString(), StringComparison.Ordinal)) continue;

                    chunks[i] = chunk with
                    {
                        Authors = resolved.AuthorsWithheld ? null : NotEmpty(chunk.Authors) ?? resolved.Authors,
                        PublicationYear = NotEmpty(chunk.PublicationYear) ?? resolved.PublicationYear,
                        AuthorsWithheld = chunk.AuthorsWithheld || resolved.AuthorsWithheld,
                    };
                }
            }
        }

        public async Task EnrichAsync(List<ChatSourceDto> sources, CancellationToken cancellationToken = default)
        {
            if (sources.Count == 0) return;

            for (var i = 0; i < sources.Count; i++)
            {
                if (sources[i].AuthorsWithheld && sources[i].Authors is not null)
                    sources[i].Authors = null;
            }

            foreach (var id in MissingIds(sources.Select(s => (s.ThesisId, NeedYear(s.Authors, s.PublicationYear), s.AuthorsWithheld))).ToList())
            {
                var resolved = await ResolveAsync(id, cancellationToken: cancellationToken);

                foreach (var source in sources)
                {
                    if (!string.Equals(source.ThesisId, id.ToString(), StringComparison.Ordinal)) continue;

                    source.Authors = resolved.AuthorsWithheld ? null : NotEmpty(source.Authors) ?? resolved.Authors;
                    source.PublicationYear = NotEmpty(source.PublicationYear) ?? resolved.PublicationYear;
                    source.AuthorsWithheld = source.AuthorsWithheld || resolved.AuthorsWithheld;
                }
            }
        }

        /// <summary>
        /// Distinct parseable thesis ids that still need at least one field,
        /// first occurrence (score order) first, capped per call. Withheld
        /// sources are skipped: their authors must never be filled in.
        /// </summary>
        private static IEnumerable<Guid> MissingIds(
            IEnumerable<(string? ThesisId, bool NeedMore, bool AuthorsWithheld)> rows)
        {
            var seen = new HashSet<Guid>();
            var emitted = 0;
            foreach (var (thesisId, needMore, authorsWithheld) in rows)
            {
                if (!needMore || authorsWithheld) continue;
                if (thesisId is null || !Guid.TryParse(thesisId, out var id)) continue;
                if (!seen.Add(id)) continue;
                if (emitted++ >= MaxResolvePerCall) yield break;
                yield return id;
            }
        }

        private async Task<SourceMetadata> GetSourcesAsync(Guid thesisId, CancellationToken cancellationToken)
        {
            if (_sourceCache.TryGetValue(thesisId, out var cached)) return cached;

            string? groupAuthors = null;
            string? submittedYear = null;
            var authorsWithheld = false;
            try
            {
                // Includes ResearchGroup + Leader + Students — the catalog's
                // author source for student theses.
                var thesis = await _thesisRepo.GetThesisByIdAsync(thesisId);
                if (thesis is not null)
                {
                    authorsWithheld = thesis.AuthorsWithheld;
                    groupAuthors = ThesisAuthorNames.Join(
                        ThesisAuthorNames.FromResearchGroup(thesis.ResearchGroup));
                    submittedYear = thesis.SubmittedAt?.Year.ToString();
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "SQL author resolution failed for thesis {ThesisId}", thesisId);
            }

            string? firestoreAuthors = null;
            string? firestoreYear = null;
            try
            {
                var stored = await _abstractService.GetStoredMetadataAsync(thesisId);
                if (stored is not null)
                {
                    firestoreAuthors = ThesisAuthorNames.Join(stored.Authors);
                    firestoreYear = stored.PublicationYear;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Firestore author resolution failed for thesis {ThesisId}", thesisId);
            }

            var source = new SourceMetadata(firestoreAuthors, firestoreYear, groupAuthors, submittedYear, authorsWithheld);
            _sourceCache[thesisId] = source;
            return source;
        }

        private static bool NeedYear(string? authors, string? year)
            => string.IsNullOrWhiteSpace(authors) || string.IsNullOrWhiteSpace(year);

        private static string? NotEmpty(string? value)
            => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }
}
