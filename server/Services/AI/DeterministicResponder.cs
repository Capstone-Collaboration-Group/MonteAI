// server/Services/AI/DeterministicResponder.cs
//
// Zero-LLM fast path for the most common, most templatable student queries:
//   - "find/list studies about X"        -> retrieval + numbered title list
//   - "who authored/wrote X"             -> retrieval + author/title/year line
//   - "what year was X published"        -> retrieval + year line
//
// These are answered with ONE retrieval call and string templates — no
// planner, no synthesizer, no gate slot, no circuit breaker. On the free-tier
// Azure OpenAI deployment (~1-2 concurrent LLM calls) this absorbs a large
// slice of research-month traffic, which is dominated by exactly these
// lookup shapes.
//
// Classification is deliberately conservative: anything that does not match
// a strict pattern — or matches but retrieves nothing usable — returns null
// and the full agent pipeline handles the question as before. A misfire only
// costs one extra retrieval.
//
// ANSWER SELECTION (the part that decides WHEN to answer at all):
//   - an explicit "titled/called/named X" (or a subject that matches a
//     retrieved title exactly) resolves to THAT thesis alone, or to a
//     "couldn't find it" reply with EMPTY sources — a topic-neighbour is
//     never presented as the requested study;
//   - an author question with neither a title nor an author match returns
//     null instead of the old "closest matches by topic" substitute;
//   - every topic-list source must clear DeterministicMinScore AND directly
//     mention the requested topic in its title/abstract. A strong match on
//     context alone cannot authorize a list of unrelated neighbours. When
//     none qualifies, return null so the agent can search and assess evidence.
//
// Auto-registered by Scrutor (namespace server.Services.AI, matching
// interface, scoped lifetime like the toolbox it shares dependencies with).

using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using server.Configuration;
using server.Models.DTOs.ChatMessage;
using server.Models.Retrieval;
using server.Services.Interfaces;

namespace server.Services.AI
{
    /// <summary>A template-rendered answer produced without any LLM call.</summary>
    public sealed record DeterministicAnswer(string Answer, IReadOnlyList<ChatSourceDto> Sources);

    public interface IDeterministicResponder
    {
        /// <summary>
        /// Attempts to answer the query with retrieval + templates only.
        /// Returns null when the query is not a recognized lookup shape or
        /// retrieval found nothing usable — the caller should run the agent.
        /// </summary>
        Task<DeterministicAnswer?> TryAnswerAsync(string query, CancellationToken cancellationToken);

        Task<DeterministicAnswer> AnswerLiteratureReviewAsync(string query, CancellationToken cancellationToken);
    }

    public sealed class DeterministicResponder : IDeterministicResponder
    {
        private readonly IPineconeService _pineconeService;
        private readonly IThesisMetadataResolver _metadataResolver;
        private readonly IAgentToolbox _toolbox;
        private readonly IApaCitationFormatter _citationFormatter;
        private readonly MonteAiAgentConfig _config;
        private readonly ILogger<DeterministicResponder> _logger;

        internal const string NoRelevantThesesText =
            "No relevant theses were found in the repository for this topic. Please try a different topic or different keywords.";

        private static readonly Regex QuotedThesisPattern = new(
            "\\b(?:thesis|study|paper|work)(?:\\s+(?:titled|called|named))?\\s+[\"“](?<title>[^\"”]+)[\"”]",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex NamedThesisPattern = new(
            @"\b(?:thesis|study|paper|work)\s+(?:titled|called|named)\s+(?<title>.+)$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex CitationRequestPattern = new(
            @"^(?:please\s+)?(?:(?:can|could|would)\s+you\s+)?(?:cite\b|(?:give|provide|format|show|generate|create|what\s+is)\b.{0,40}\bAPA(?:\s+7(?:th)?)?\s+(?:citation|reference)\b)",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex CitationTopicPattern = new(
            @"\b(?:thesis|study|paper)\s+(?:about|on|regarding)\s+(?<subject>.+)$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex OutlineTopicPattern = new(
            @"\b(?:on|about|regarding|topic\s+is)\s+(?<subject>[^?]+)[?.!]*$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex AbstractDetailPattern = new(
            @"\b(?:abstract|findings|conclude[ds]?|conclusions?|methodology|results)\b",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        // "who authored/wrote X" / "who is the author of X"
        private static readonly Regex WhoAuthoredPattern = new(
            @"^who\s+(?:authored|wrote|is\s+(?:the\s+)?author\s+of)\s+(?<subject>.+?)[\s\?.!]*$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        // "studies/research/papers by|authored by|written by X"
        private static readonly Regex StudiesByPattern = new(
            @"^(?:find|list|show|search\s+for|look\s+for)?\s*(?:studies|research|papers|theses|thesis)?\s*(?:by|authored\s+by|written\s+by)\s+(?<subject>.+?)[\s\?.!]*$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        // "what year was X published/written/submitted" / "when was X published"
        private static readonly Regex YearPattern = new(
            @"^(?:what\s+year\s+(?:was|is)|when\s+(?:was|is))\s+(?<subject>.+?)(?:\s+(?:published|written|submitted|finished|completed))?[\s\?.!]*$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        // "the thesis/study/paper titled|called|named X" — an EXPLICIT title
        // reference. These must resolve to exactly that thesis or say "not
        // found"; a topic-neighbour is never an acceptable substitute.
        private static readonly Regex ExplicitTitlePattern = new(
            @"^(?:the\s+)?(?:(?:thesis|study|paper|research\s+paper|article|document|work)\s+)?(?:titled|called|named)\s+(?<title>.+)$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        // Compound-question tails: "<title>, and what year was it published" —
        // the clause after the COMMA (never a bare "and", which titles and
        // topics contain legitimately) is a second question, not part of the
        // subject. A "?" already truncates in CleanSubject before this runs.
        private static readonly Regex CompoundTailPattern = new(
            @",\s*(?:and\s+|then\s+)?(?:what|when|how|why|who|which|is|was|are|were|did|does|do|can|could|please|give|tell|list|show|cite|summarize|provide)\b.*$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        public DeterministicResponder(
            IPineconeService pineconeService,
            IThesisMetadataResolver metadataResolver,
            IAgentToolbox toolbox,
            IApaCitationFormatter citationFormatter,
            IOptions<MonteAiAgentConfig> config,
            ILogger<DeterministicResponder> logger)
        {
            _pineconeService = pineconeService;
            _metadataResolver = metadataResolver;
            _toolbox = toolbox;
            _citationFormatter = citationFormatter;
            _config = config.Value;
            _logger = logger;
        }

        public async Task<DeterministicAnswer?> TryAnswerAsync(string query, CancellationToken cancellationToken)
        {
            var trimmed = query.Trim();
            if (trimmed.Length == 0) return null;

            // Specific-title and citation lookups never fall back to a topic
            // neighbour, even when the optional retrieval fast path is off.
            var yearMatch = YearPattern.Match(trimmed);
            var citation = CitationRequestPattern.IsMatch(trimmed);
            var quoted = QuotedThesisPattern.Match(trimmed);
            if (quoted.Success)
            {
                return await AnswerTitleAsync(quoted.Groups["title"].Value.Trim(), citation,
                    AbstractDetailPattern.IsMatch(trimmed.Remove(quoted.Index, quoted.Length)), cancellationToken);
            }

            var named = NamedThesisPattern.Match(yearMatch.Success ? yearMatch.Groups["subject"].Value : trimmed);
            if (named.Success)
            {
                var title = CleanSubject(named.Groups["title"].Value);
                return await AnswerTitleAsync(title, citation, AbstractDetailPattern.IsMatch(trimmed), cancellationToken);
            }

            if (citation)
                return await AnswerCitationByTopicAsync(trimmed, cancellationToken);

            if (!_config.DeterministicFastPathEnabled) return null;

            if (yearMatch.Success)
            {
                var subject = CleanSubject(yearMatch.Groups["subject"].Value);
                if (subject.Length >= 3)
                    return await AnswerTitleAsync(subject, false, false, cancellationToken);
            }

            if (WhoAuthoredPattern.Match(trimmed) is { Success: true } whoMatch)
            {
                return await AnswerAuthorAsync(whoMatch.Groups["subject"].Value.Trim(), viaStudiesBy: false, cancellationToken);
            }

            if (StudiesByPattern.Match(trimmed) is { Success: true } byMatch &&
                byMatch.Groups["subject"].Value.Trim().Length >= 3)
            {
                return await AnswerAuthorAsync(byMatch.Groups["subject"].Value.Trim(), viaStudiesBy: true, cancellationToken);
            }

            if (TopicQuery.TryParse(trimmed) is { } topic)
            {
                return await AnswerTopicListAsync(topic, cancellationToken);
            }

            return null;
        }

        // ────────────────────── per-pattern answers ──────────────────────

        private async Task<DeterministicAnswer> AnswerTitleAsync(string title, bool cite, bool includeAbstract, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(title)) return new("Please provide the thesis's exact catalog title.", []);
            var records = await _toolbox.FindIndexedByTitleAsync(title, ct);
            if (records.Count == 0) return NotFoundAnswer(title);
            if (records.Count > 1) return new($"More than one indexed thesis is titled \"{title}\". Please specify the record by its author or publication year.", []);

            var source = records[0];
            if (cite) return CitationAnswer(source);

            var answer = new StringBuilder(SingleThesisAnswer(source).Answer);
            if (includeAbstract)
            {
                var excerpt = ShortExcerpt(source.FullExcerpt ?? source.Snippet);
                answer.Append("\n\nI can only verify details in the catalog abstract, not the full thesis. ");
                if (excerpt is null) answer.Append("No abstract excerpt is available for this record.");
                else answer.Append("Abstract excerpt: \"").Append(excerpt).Append("\" [Source 1]");
            }
            return new(answer.ToString(), [source]);
        }

        private async Task<DeterministicAnswer> AnswerCitationByTopicAsync(string query, CancellationToken ct)
        {
            var match = CitationTopicPattern.Match(query);
            var topic = match.Success ? TopicQuery.FromSubject(match.Groups["subject"].Value) : null;
            if (topic is null) return new("Which thesis should I cite? Give me its exact catalog title or ask for a citation for a thesis on a specific topic.", []);

            var candidates = (await RetrieveDedupedAsync(topic.Subject, 12, ct))
                .Where(s => s.ThesisId != null && s.Title != null && topic.HasTopicEvidence(s))
                .DistinctBy(s => s.ThesisId)
                .Take(2)
                .ToList();
            if (candidates.Count == 0) return new(NoRelevantThesesText, []);
            if (candidates.Count > 1)
            {
                var titles = string.Join("\n", candidates.Select((s, i) => $"{i + 1}. {s.Title} [Source {i + 1}]"));
                return new($"I found multiple theses on this topic. Ask me to cite one by its exact title:\n\n{titles}", candidates);
            }

            // Re-read the record instead of formatting dates that may have come
            // from an older vector or from a fallback submission timestamp.
            var canonical = (await _toolbox.FindIndexedByTitleAsync(candidates[0].Title!, ct))
                .FirstOrDefault(s => string.Equals(s.ThesisId, candidates[0].ThesisId, StringComparison.OrdinalIgnoreCase));
            return canonical is null ? new(NoRelevantThesesText, []) : CitationAnswer(canonical);
        }

        private DeterministicAnswer CitationAnswer(ChatSourceDto source) =>
            new($"APA 7 reference:\n\n{_citationFormatter.FormatApa7(source)}\n\n[Source 1]", [source]);

        public async Task<DeterministicAnswer> AnswerLiteratureReviewAsync(string query, CancellationToken ct)
        {
            var match = OutlineTopicPattern.Match(query);
            var topic = match.Success ? TopicQuery.FromSubject(match.Groups["subject"].Value) : null;
            if (topic is null)
                return new("I can help you outline Chapter 2 and compare cited studies, but I won't write the submission-ready chapter for you. What's your research topic?", []);

            var sources = (await RetrieveDedupedAsync(topic.Subject, 12, ct))
                .Where(topic.HasTopicEvidence)
                .DistinctBy(s => s.ThesisId ?? s.Title)
                .Take(Math.Clamp(_config.MaxSources, 1, 3))
                .ToList();

            var answer = new StringBuilder("I can help you plan Chapter 2 and gather cited reading notes. Write the final review in your own words.\n\n")
                .Append("1. Define the scope. Explain which aspects of ").Append(topic.Subject).Append(" your review will cover.\n")
                .Append("2. Review related studies. Group them by theme instead of listing one summary after another.\n");
            for (var i = 0; i < sources.Count; i++)
            {
                var source = sources[i];
                answer.Append("   - ").Append(source.Title ?? "Untitled thesis").Append(" [Source ").Append(i + 1).Append(']');
                var excerpt = ShortExcerpt(source.FullExcerpt ?? source.Snippet, 180);
                if (excerpt is not null) answer.Append(" — Abstract excerpt: \"").Append(excerpt).Append('"');
                answer.AppendLine();
            }
            if (sources.Count == 0) answer.AppendLine("   No matching repository abstracts were found; try a related term or a specific title.");
            answer.Append("3. Compare the evidence. Note each study's method, findings, and limitations. Check the thesis itself for details not stated in its abstract.\n")
                .Append("4. Identify a gap. Explain what the studies leave open and how your own research will address it.");
            return new(answer.ToString(), sources);
        }

        private static string? ShortExcerpt(string? text, int maxLength = 300)
        {
            if (string.IsNullOrWhiteSpace(text)) return null;
            var firstLine = text.Trim().ReplaceLineEndings(" ");
            var sentence = Regex.Match(firstLine, @"[.!?](?=\s|$)");
            if (sentence.Success) firstLine = firstLine[..(sentence.Index + 1)];
            return firstLine.Length > maxLength ? firstLine[..maxLength].TrimEnd() + "…" : firstLine;
        }

        private async Task<DeterministicAnswer?> AnswerTopicListAsync(TopicQuery topic, CancellationToken ct)
        {
            var sources = await RetrieveDedupedAsync(topic.Subject, topK: 12, ct);
            if (sources.Count == 0) return null;

            // Scores rank similarity, not coverage of the full topic. Require
            // content evidence AND the score floor independently for each
            // thesis, instead of letting the strongest hit qualify every row.
            var supported = sources
                .Where(s => s.Score >= _config.DeterministicMinScore && topic.HasDirectEvidence(s))
                .OrderByDescending(s => s.Score)
                .ToList();
            if (supported.Count == 0)
            {
                _logger.LogInformation(
                    "Deterministic topic list skipped for '{Subject}': no source has direct topic evidence and score >= {Floor:0.###}",
                    topic.Subject, _config.DeterministicMinScore);
                return null;
            }

            var shown = supported.Take(Math.Max(1, _config.MaxSources)).ToList();
            var sb = new StringBuilder();
            sb.Append("I found the following studies in the repository about **").Append(topic.Subject).Append("**:\n\n");
            for (var i = 0; i < shown.Count; i++)
            {
                var s = shown[i];
                sb.Append((i + 1)).Append(". ").Append(s.Title ?? "Untitled").Append("");
                if (!string.IsNullOrWhiteSpace(s.Authors)) sb.Append(" — ").Append(s.Authors);
                if (!string.IsNullOrWhiteSpace(s.PublicationYear)) sb.Append(" (").Append(s.PublicationYear).Append(')');
                sb.Append(" [Source ").Append(i + 1).Append("]\n");
            }
            if (supported.Count > shown.Count)
            {
                sb.Append("\nAsk me about any of these for details, or rephrase to search for something else.");
            }

            return new DeterministicAnswer(sb.ToString(), shown);
        }

        private async Task<DeterministicAnswer?> AnswerAuthorAsync(string subject, bool viaStudiesBy, CancellationToken ct)
        {
            var cleaned = CleanSubject(subject);
            if (cleaned.Length < 3) return null;

            // Explicit title reference ("the thesis titled X"): resolve to THAT
            // thesis or report "not found" — never to a topic-neighbour, and
            // never gated behind the author-token filter below (a title match
            // bypasses it outright).
            var explicitTitle = TryExtractExplicitTitle(cleaned, out var requestedTitle);
            var lookup = explicitTitle ? requestedTitle! : cleaned;

            if (explicitTitle) return await AnswerTitleAsync(lookup, false, false, ct);
            if (!viaStudiesBy)
            {
                var records = await _toolbox.FindIndexedByTitleAsync(cleaned, ct);
                if (records.Count == 1) return SingleThesisAnswer(records[0]);
                if (records.Count > 1) return new($"More than one indexed thesis is titled \"{cleaned}\". Please specify the record by its author or publication year.", []);
            }

            // For "studies by X" the subject IS the author; for "who authored X"
            // it may be a title OR a name — semantic search handles both (the
            // validated planner recipe puts author names inside the query too).
            var sources = await RetrieveDedupedAsync(lookup, topK: 12, ct);

            if (sources.Count == 0) return null;

            var surname = ExtractSignificantNameTokens(cleaned);

            // Prefer sources whose author metadata actually mentions the name.
            List<ChatSourceDto> authorMatches = [];
            if (surname.Count > 0)
            {
                authorMatches = sources
                    .Where(s => !string.IsNullOrWhiteSpace(s.Authors) &&
                                surname.All(token =>
                                    s.Authors.Contains(token, StringComparison.OrdinalIgnoreCase)))
                    .Take(5)
                    .ToList();
            }

            // Neither a title nor an author match: the old fallback served the
            // top-3 TOPIC matches as if they answered the question (the root
            // cause of "wrong thesis presented as the answer"). Hand the query
            // to the agent instead — one retrieval was already spent, so a
            // misfire costs only one more.
            if (authorMatches.Count == 0) return null;

            var sb = new StringBuilder();
            sb.Append(viaStudiesBy
                ? "Here are the studies"
                : "Here is what the repository holds");
            sb.Append(" by **").Append(cleaned).Append("**:\n\n");
            for (var i = 0; i < authorMatches.Count; i++)
            {
                var s = authorMatches[i];
                sb.Append((i + 1)).Append(". **").Append(s.Title ?? "Untitled").Append("**");
                sb.Append(" — ").Append(
                    s.AuthorsWithheld
                        ? "authors withheld at their request"
                        : string.IsNullOrWhiteSpace(s.Authors) ? "Author(s) unknown" : s.Authors);
                if (!string.IsNullOrWhiteSpace(s.PublicationYear)) sb.Append(" (").Append(s.PublicationYear).Append(')');
                sb.Append(" [Source ").Append(i + 1).Append("]\n");
            }
            sb.Append("\nAsk about any of these for more detail.");

            return new DeterministicAnswer(sb.ToString(), authorMatches);
        }

        // ────────────────────── shared helpers ──────────────────────

        /// <summary>
        /// Strips compound-question tails from a captured subject: everything
        /// after the first "?" and any ", and what/when/how…"-style second
        /// question after a comma. "Who authored X, and what year was it
        /// published" must look up X — not the whole sentence.
        /// </summary>
        private static string CleanSubject(string subject)
        {
            var s = subject.Trim();

            var q = s.IndexOf('?');
            if (q >= 0) s = s[..q];

            s = CompoundTailPattern.Replace(s, string.Empty);

            return s.Trim().TrimEnd(',', '.', '!', '?', ':', ';').Trim();
        }

        /// <summary>True when the subject carries an explicit titled/called/named marker; <paramref name="title"/> is the text after it.</summary>
        private static bool TryExtractExplicitTitle(string subject, out string title)
        {
            var match = ExplicitTitlePattern.Match(subject);
            var candidate = match.Success ? CleanSubject(match.Groups["title"].Value) : string.Empty;
            if (candidate.Length >= 3)
            {
                title = candidate;
                return true;
            }
            title = string.Empty;
            return false;
        }

        /// <summary>Answer for an explicitly requested thesis that does not exist — EMPTY sources so the panel is cleared instead of showing neighbours.</summary>
        private static DeterministicAnswer NotFoundAnswer(string requested) => new(
            $"I couldn't find a thesis titled \"{requested}\" in the repository. " +
            "It may not have been submitted yet, or the title may be slightly different — " +
            "check the spelling, or ask me to search for studies about a related topic instead.",
            []);

        /// <summary>One-thesis answer: title, authors, year, single citation.</summary>
        private static DeterministicAnswer SingleThesisAnswer(ChatSourceDto source)
        {
            var sb = new StringBuilder();
            sb.Append(source.Title ?? "Untitled thesis")
                .Append("\nAuthors: ").Append(
                    source.AuthorsWithheld
                        ? "withheld at the author's request"
                        : source.Authors ?? "Not recorded")
                .Append("\nPublication year: ").Append(source.PublicationYear ?? "Not recorded")
                .Append(" [Source 1]");
            return new DeterministicAnswer(sb.ToString(), [source]);
        }

        /// <summary>
        /// One semantic retrieval, keeping only the best-scoring chunk per
        /// thesis (these templates LIST studies — title/author/year — so a
        /// document must not appear as multiple numbered entries) after the
        /// global ScoreThreshold drops off-topic matches. Wider topK
        /// compensates for the per-thesis collapse.
        /// </summary>
        private async Task<List<ChatSourceDto>> RetrieveDedupedAsync(string query, int topK, CancellationToken ct)
        {
            var chunks = await _pineconeService.RetrieveRelevantChunksAsync(
                query, new RetrievalOptions { TopK = topK }, ct);

            var perThesis = new Dictionary<string, int>(StringComparer.Ordinal);
            var sources = new List<ChatSourceDto>();
            var maxPerThesis = Math.Max(1, _config.MaxPassagesPerThesis);

            foreach (var chunk in chunks)
            {
                var key = chunk.ThesisId ?? chunk.Title ?? chunk.Url ?? Guid.NewGuid().ToString();
                if (perThesis.GetValueOrDefault(key) >= maxPerThesis) continue;
                perThesis[key] = perThesis.GetValueOrDefault(key) + 1;

                sources.Add(new ChatSourceDto
                {
                    ThesisId = chunk.ThesisId,
                    Title = chunk.Title,
                    Authors = chunk.Authors,
                    PublicationYear = chunk.PublicationYear,
                    AuthorsWithheld = chunk.AuthorsWithheld,
                    Snippet = chunk.Text.Length > 600 ? chunk.Text[..600] + "…" : chunk.Text,
                    FullExcerpt = chunk.Text.Length > 4000 ? chunk.Text[..4000] + "…" : chunk.Text,
                    Score = double.TryParse(chunk.RelevanceScore, out var score) ? score : null,
                    Url = chunk.Url,
                });
            }

            // Fill author/year from SQL/Firestore when the vector metadata
            // lacks them (vectors from before the ingest-time fix, or recovery
            // jobs with null metadata) — must happen BEFORE AnswerAuthorAsync
            // filters on author names and before "(year)" templates render.
            await _metadataResolver.EnrichAsync(sources, ct);

            _logger.LogInformation(
                "Deterministic fast path retrieved {Count} deduped thesis source(s) for query '{Query}'",
                sources.Count, query);
            return sources;
        }

        /// <summary>Lowercased tokens of a person-name query longer than 2 chars ("Juan Dela Cruz" -> [juan, dela, cruz]).</summary>
        private static List<string> ExtractSignificantNameTokens(string name)
        {
            return name
                .Split([' ', ',', '-'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Where(t => t.Length > 2 && !t.Equals("the", StringComparison.OrdinalIgnoreCase))
                .Select(t => t.ToLowerInvariant())
                .Distinct()
                .ToList();
        }
    }
}
