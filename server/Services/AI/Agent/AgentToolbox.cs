// server/Services/AI/Agent/AgentToolbox.cs
//
// Implementation of the agent's tool layer — the "actions" the planner can
// choose from. Every tool returns a ToolExecutionResult carrying:
//   - Observation: plain text fed back into the planner/synthesizer prompt
//   - Sources:     structured ChatSourceDto citations that are merged into
//                  the final answer's source list
//
// Tools (and why they exist):
//   1. semantic_search  — dense retrieval over thesis abstracts (Pinecone +
//                        text-embedding-3-small). The default research tool.
//   2. keyword_search   — exact-match LIKE search over Azure SQL theses
//                        (titles + abstracts). Catches acronyms and exact
//                        names that embeddings miss; this is the "hybrid"
//                        retrieval half.
//   3. thesis_metadata  — full SQL record for one thesis by id, letting the
//                        agent drill into a document surfaced by a search.
//
// The toolbox is auto-registered by Scrutor (namespace server.Services.AI,
// interface IAgentToolbox).

using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using server.Models.Agent;
using server.Models.DTOs.ChatMessage;
using server.Models.Entities;
using server.Models.Retrieval;
using server.Repositories.Interfaces;
using server.Services.Interfaces;

namespace server.Services.AI.Agent
{
    public class AgentToolbox : IAgentToolbox
    {
        private readonly IPineconeService _pineconeService;
        private readonly IThesisRepository _thesisRepository;
        private readonly IThesisMetadataResolver _metadataResolver;
        private readonly IThesisAbstractService _abstractService;
        private readonly ILogger<AgentToolbox> _logger;

        /// <summary>Characters of a source's text included in prompt observations — keeps the context window small while still showing the synthesizer each source's title/authors/year/abstract (metadata-only ingestion).</summary>
        private const int SnippetLength = 600;
        /// <summary>Cap for the synthesis-only full excerpt — comfortably above the longest abstract in the corpus.</summary>
        private const int FullExcerptLength = 4000;

        /// <summary>Hard cap per tool observation so one call cannot blow up the prompt.</summary>
        private const int MaxObservationLength = 4000;

        public AgentToolbox(
            IPineconeService pineconeService,
            IThesisRepository thesisRepository,
            IThesisMetadataResolver metadataResolver,
            IThesisAbstractService abstractService,
            ILogger<AgentToolbox> logger)
        {
            _pineconeService = pineconeService;
            _thesisRepository = thesisRepository;
            _metadataResolver = metadataResolver;
            _abstractService = abstractService;
            _logger = logger;
        }

        /// <summary>
        /// Tool descriptions for the planner. Since the Phi-4-mini retirement
        /// this manifest is NOT sent per-request — it is rendered ONCE and
        /// baked into the monteai-agent-planner Foundry agent definition (see
        /// the AgentPrompts.cs header). Re-bake after changing it here, and
        /// validate with `dotnet run --project server -- --prompt-check`
        /// before shipping.
        /// </summary>
        public string GetToolManifest() =>
            """
            1. semantic_search — meaning-based search over thesis abstracts. DEFAULT choice for research questions. toolArgs: {"query": string, "topK"?: int, "yearFrom"?: int, "yearTo"?: int}
               - Author questions ("studies by X"): put the author's full name inside "query".
               - Year questions ("published in 2019", "between 2019 and 2022"): pass yearFrom/yearTo as NUMBERS, never as quoted strings. Omit both when no year is mentioned.
            2. keyword_search — exact-word search over titles/abstracts. ONLY for exact acronyms, standard numbers, or exact titles. toolArgs: {"term": string, "limit"?: int}
            3. thesis_metadata — full record of one thesis. ONLY when a thesisId is already known. toolArgs: {"thesisId": string}
            """;

        /// <inheritdoc />
        public async Task<ToolExecutionResult> ExecuteAsync(string toolName, JsonElement? arguments, CancellationToken cancellationToken = default)
        {
            try
            {
                return toolName switch
                {
                    "semantic_search" => await SemanticSearchAsync(arguments, cancellationToken),
                    "keyword_search" => await KeywordSearchAsync(arguments, cancellationToken),
                    "thesis_metadata" => await ThesisMetadataAsync(arguments, cancellationToken),
                    _ => new ToolExecutionResult(
                        Observation: $"Unknown tool '{toolName}'. Valid tools: semantic_search, keyword_search, thesis_metadata.",
                        Sources: []),
                };
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Tool {Tool} failed", toolName);
                // The agent can recover: the failure becomes an observation.
                return new ToolExecutionResult(
                    Observation: $"Tool '{toolName}' failed: {ex.Message}. Try a different tool or finish with what you have.",
                    Sources: []);
            }
        }

        public async Task<IReadOnlyList<ChatSourceDto>> FindIndexedByTitleAsync(string title, CancellationToken cancellationToken = default)
        {
            var theses = await _thesisRepository.FindIndexedByTitleAsync(title, cancellationToken);
            var sources = new List<ChatSourceDto>(theses.Count);
            foreach (var thesis in theses)
            {
                sources.Add(await BuildCatalogSourceAsync(thesis, cancellationToken));
            }
            return sources;
        }

        // ─────────────────── semantic_search (Pinecone) ───────────────────

        private async Task<ToolExecutionResult> SemanticSearchAsync(JsonElement? arguments, CancellationToken ct)
        {
            // The planner occasionally swaps argument keys between the two
            // search tools; accept either name rather than wasting a retry.
            var query = AgentJson.GetStringArg(arguments, "query")
                        ?? AgentJson.GetStringArg(arguments, "term");
            if (string.IsNullOrWhiteSpace(query))
            {
                return new ToolExecutionResult(
                    Observation: "semantic_search failed: the 'query' argument is required.",
                    Sources: []);
            }

            var options = new RetrievalOptions
            {
                TopK = AgentJson.GetIntArg(arguments, "topK"),
                YearFrom = AgentJson.GetIntArg(arguments, "yearFrom"),
                YearTo = AgentJson.GetIntArg(arguments, "yearTo"),
                ThesisId = AgentJson.GetStringArg(arguments, "thesisId"),
            };

            var chunks = await _pineconeService.RetrieveRelevantChunksAsync(query, options, ct);
            var sources = chunks.Select(ToSource).ToList();

            // Vectors ingested before authors were resolved (or by a recovery
            // job with null metadata) cite as "Unknown" — fill them from SQL/
            // Firestore so both the planner observation and the merged
            // citation list carry real author-year data.
            await _metadataResolver.EnrichAsync(sources, ct);

            return new ToolExecutionResult(
                Observation: FormatSources(sources),
                Sources: sources);
        }

        // ─────────────────── keyword_search (Azure SQL) ───────────────────

        private async Task<ToolExecutionResult> KeywordSearchAsync(JsonElement? arguments, CancellationToken ct)
        {
            // Alias tolerance — see SemanticSearchAsync.
            var term = AgentJson.GetStringArg(arguments, "term")
                       ?? AgentJson.GetStringArg(arguments, "query");
            if (string.IsNullOrWhiteSpace(term))
            {
                return new ToolExecutionResult(
                    Observation: "keyword_search failed: the 'term' argument is required.",
                    Sources: []);
            }

            var limit = Math.Clamp(AgentJson.GetIntArg(arguments, "limit") ?? 5, 1, 10);
            var theses = new List<Thesis>();
            var seen = new HashSet<Guid>();

            // Standard-number designations are written both ways in the corpus
            // ("ISO 25010" in one thesis, "ISO/IEC 25010" in another) — one
            // literal LIKE cannot match across them, so each variant is tried
            // and the hits are merged. Ordinary terms yield a single variant
            // (the original) and behave exactly as before.
            foreach (var candidate in BuildSearchTerms(term))
            {
                foreach (var thesis in await _thesisRepository.SearchByKeywordAsync(candidate, limit, ct))
                {
                    if (seen.Add(thesis.Id)) theses.Add(thesis);
                }
                if (theses.Count >= limit) break;
            }
            theses = theses.OrderByDescending(t => t.SubmittedAt).Take(limit).ToList();

            var sources = new List<ChatSourceDto>(theses.Count);
            foreach (var thesis in theses)
            {
                sources.Add(await BuildCatalogSourceAsync(thesis, ct));
            }

            var sb = new StringBuilder();
            sb.Append("keyword_search('").Append(term).Append("') found ").Append(sources.Count).Append(" theses:");
            foreach (var s in sources)
            {
                sb.Append("\n- [").Append(s.ThesisId).Append("] ").Append(s.Title ?? "Untitled");
                if (s.PublicationYear is not null) sb.Append(" (").Append(s.PublicationYear).Append(')');
                if (!string.IsNullOrEmpty(s.Snippet)) sb.Append(" — ").Append(s.Snippet);
            }

            // Keyword search rarely finds short phrases verbatim — always
            // nudge the planner toward semantic_search when nothing matches
            // rather than burning another step on a failing approach.
            if (sources.Count == 0)
            {
                sb.Append("\nNote: keyword_search matches EXACT phrases in titles/abstracts. Consider semantic_search for meaning-based search.");
            }

            return new ToolExecutionResult(
                Observation: Truncate(sb.ToString(), MaxObservationLength),
                Sources: sources);
        }

        // ─────────────────── thesis_metadata (Azure SQL) ───────────────────

        private async Task<ToolExecutionResult> ThesisMetadataAsync(JsonElement? arguments, CancellationToken ct)
        {
            var id = AgentJson.GetStringArg(arguments, "thesisId");
            if (string.IsNullOrWhiteSpace(id) || !Guid.TryParse(id, out var thesisId))
            {
                return new ToolExecutionResult(
                    Observation: "thesis_metadata failed: 'thesisId' must be a valid GUID.",
                    Sources: []);
            }

            var thesis = await _thesisRepository.FindIndexedByIdAsync(thesisId, ct);
            // Same visibility rule as keyword_search: the agent's tools serve
            // students, so a draft/failed row must not be readable by GUID
            // (reported as absent rather than forbidden, so a guesser cannot
            // distinguish "exists but hidden" from "does not exist").
            if (thesis is null)
            {
                return new ToolExecutionResult(
                    Observation: $"thesis_metadata: no thesis with id {thesisId} exists.",
                    Sources: []);
            }

            var source = await BuildCatalogSourceAsync(thesis, ct);

            var sb = new StringBuilder();
            sb.Append("Thesis record:\n");
            sb.Append("  Id: ").Append(thesis.Id).Append('\n');
            sb.Append("  Title: ").Append(thesis.Title ?? "Untitled").Append('\n');
            sb.Append("  Status: ").Append(thesis.Status ?? "Unknown").Append('\n');
            sb.Append("  Submitted: ").Append(thesis.SubmittedAt?.ToString("yyyy-MM-dd") ?? "n.d.").Append('\n');
            if (!string.IsNullOrWhiteSpace(source.Authors))
                sb.Append("  Author(s): ").Append(source.Authors).Append('\n');
            else if (source.AuthorsWithheld)
                sb.Append("  Author(s): withheld at the author's request — do not guess or name them\n");
            if (!string.IsNullOrWhiteSpace(source.PublicationYear))
                sb.Append("  Year: ").Append(source.PublicationYear).Append('\n');
            sb.Append("  Abstract: ").Append(source.Snippet ?? "(not available)");

            return new ToolExecutionResult(
                Observation: Truncate(sb.ToString(), MaxObservationLength),
                Sources: [source]);
        }

        // ─────────────────── shared helpers ───────────────────

        private async Task<ChatSourceDto> BuildCatalogSourceAsync(Thesis thesis, CancellationToken ct)
        {
            var metadata = await _metadataResolver.ResolveBibliographicAsync(thesis.Id, ct);
            var abstractText = Guid.TryParse(thesis.Abstract, out _)
                ? await _abstractService.GetLatestAsync(thesis.Id)
                : thesis.Abstract;
            ct.ThrowIfCancellationRequested();

            return new ChatSourceDto
            {
                ThesisId = thesis.Id.ToString(),
                Title = thesis.Title,
                Authors = metadata.Authors,
                PublicationYear = metadata.PublicationYear,
                AuthorsWithheld = metadata.AuthorsWithheld,
                Snippet = Truncate(abstractText, SnippetLength),
                FullExcerpt = Truncate(abstractText, FullExcerptLength),
                Url = thesis.FilePath,
            };
        }

        /// <summary>
        /// Literal search variants for a keyword_search term. Standard-number
        /// designations appear in both forms across theses — "ISO 25010" vs
        /// "ISO/IEC 25010" — so an org+number term expands to:
        ///   the typed form, the no-space form ("ISO25010"), each body of a
        ///   multi-body designation ("ISO 25010" / "IEC 25010" from
        ///   "ISO/IEC 25010"), and the dual-body form for a lone standards
        ///   body ("ISO 25010" -> also "ISO/IEC 25010").
        /// Everything else returns just the original term (plain LIKE).
        /// </summary>
        private static List<string> BuildSearchTerms(string term)
        {
            var trimmed = term.Trim();
            var variants = new List<string> { trimmed };

            var match = Regex.Match(
                trimmed, @"^(?<org>[A-Za-z][A-Za-z./]*?)\s+(?<num>\d+(?:\.\d+)*)$");
            if (!match.Success) return variants;

            var org = match.Groups["org"].Value;
            var num = match.Groups["num"].Value;

            void Add(string candidate)
            {
                if (!string.IsNullOrWhiteSpace(candidate) &&
                    !variants.Contains(candidate, StringComparer.OrdinalIgnoreCase))
                {
                    variants.Add(candidate);
                }
            }

            Add(org.Replace(" ", string.Empty) + num);            // ISO25010
            foreach (var body in org.Split('/', StringSplitOptions.RemoveEmptyEntries))
            {
                Add($"{body} {num}");                             // ISO 25010 / IEC 25010
            }
            // The one dual-body designation used in this corpus: a lone "ISO"
            // number is often filed as "ISO/IEC <n>" (and vice versa above).
            if (!org.Contains('/') && org.Equals("ISO", StringComparison.OrdinalIgnoreCase))
            {
                Add($"ISO/IEC {num}");                            // ISO 25010 -> ISO/IEC 25010
            }

            return variants;
        }

        private static ChatSourceDto ToSource(Chunk chunk) => new()
        {
            ThesisId = chunk.ThesisId,
            Title = chunk.Title,
            Authors = chunk.Authors,
            PublicationYear = chunk.PublicationYear,
            AuthorsWithheld = chunk.AuthorsWithheld,
            Snippet = Truncate(chunk.Text, SnippetLength),
            FullExcerpt = Truncate(chunk.Text, FullExcerptLength),
            Score = double.TryParse(chunk.RelevanceScore, out var score) ? score : null,
            Url = chunk.Url,
        };

        /// <summary>Formats retrieved chunks as the numbered "[Source n]" block used by the synthesizer prompt.</summary>
        private static string FormatSources(IReadOnlyList<ChatSourceDto> sources)
        {
            if (sources.Count == 0)
            {
                return "semantic_search: no relevant chunks passed the relevance threshold. Try rephrasing the query or use keyword_search.";
            }

            var sb = new StringBuilder();
            sb.Append("semantic_search retrieved ").Append(sources.Count).Append(" relevant passages:");
            for (var i = 0; i < sources.Count; i++)
            {
                var s = sources[i];
                sb.Append("\n- [Source ").Append(i + 1).Append("] ")
                  .Append(s.Title ?? "Untitled")
                  .Append(" | Author(s): ").Append(
                        s.AuthorsWithheld
                            ? "withheld at the author's request"
                            : string.IsNullOrWhiteSpace(s.Authors) ? "Unknown" : s.Authors)
                  .Append(" | Year: ").Append(string.IsNullOrWhiteSpace(s.PublicationYear) ? "n.d." : s.PublicationYear)
                  .Append(" | ThesisId: ").Append(s.ThesisId ?? "n/a");
                if (s.Snippet is not null)
                {
                    sb.Append("\n  Excerpt: ").Append(s.Snippet);
                }
            }
            return Truncate(sb.ToString(), MaxObservationLength);
        }

        private static string? Truncate(string? text, int maxLength)
        {
            if (string.IsNullOrEmpty(text) || text.Length <= maxLength) return text;
            return text[..maxLength] + "…";
        }
    }
}
