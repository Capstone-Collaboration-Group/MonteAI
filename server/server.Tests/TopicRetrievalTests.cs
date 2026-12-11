using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using server.Configuration;
using server.Infrastructure;
using server.Models.Agent;
using server.Models.DTOs.ChatMessage;
using server.Models.Retrieval;
using server.Services.AI;
using server.Services.Interfaces;

namespace server.Tests;

public class TopicRetrievalTests
{
    private const string InjectionQuery =
        "Find theses about detecting prompt injection in research assistants.";

    [Theory]
    [InlineData(0.28)]
    [InlineData(0.50)]
    [InlineData(0.90)]
    public async Task DeterministicLookup_ContextOnlyMatchesFallThroughRegardlessOfScore(double score)
    {
        var pinecone = new FakePinecone(ContextOnlyMatches(score));
        var responder = CreateResponder(pinecone, new MonteAiAgentConfig());

        var answer = await responder.TryAnswerAsync(InjectionQuery, CancellationToken.None);

        Assert.Null(answer);
        Assert.Equal(QueryClass.Research, QueryModeration.Classify(InjectionQuery));
    }

    [Fact]
    public async Task DeterministicLookup_RequiresEvidenceAndScoreForEveryListedThesis()
    {
        var supported = Thesis("Modular Learning in Basic Education", "A study of modular learning.", 0.33);
        var unrelated = Thesis("Student Monitoring", "A smart ID attendance monitoring system.", 0.32);
        var weak = Thesis("Modular Learning at Home", "A study of modular learning at home.", 0.24);
        var pinecone = new FakePinecone([unrelated, weak, supported]);
        var responder = CreateResponder(pinecone, new MonteAiAgentConfig());

        var answer = await responder.TryAnswerAsync("Find studies about modular learning.", CancellationToken.None);

        Assert.NotNull(answer);
        Assert.Equal(supported.ThesisId, Assert.Single(answer.Sources).ThesisId);
        Assert.DoesNotContain(unrelated.Title!, answer.Answer);
        Assert.DoesNotContain(weak.Title!, answer.Answer);
    }

    [Fact]
    public async Task DeterministicLookup_ChecksTheFullAbstractNotJustTheSnippet()
    {
        var abstractText = new string('x', 650) + " The study evaluates modular learning.";
        var source = Thesis("Learning Outcomes", abstractText, 0.33);
        var responder = CreateResponder(new FakePinecone([source]), new MonteAiAgentConfig());

        var answer = await responder.TryAnswerAsync("Find studies about modular learning.", CancellationToken.None);

        Assert.NotNull(answer);
        var citation = Assert.Single(answer.Sources);
        Assert.DoesNotContain("modular learning", citation.Snippet!);
        Assert.Contains("modular learning", citation.FullExcerpt!);
    }

    [Fact]
    public async Task DeterministicLookup_ParaphrasedTopicNeedsTheAgentRatherThanATemplate()
    {
        var source = Thesis("Prompt Injection Detection for Research Assistants",
            "A research assistant detects prompt injection using a classifier.", 0.40);
        var responder = CreateResponder(new FakePinecone([source]), new MonteAiAgentConfig());

        var answer = await responder.TryAnswerAsync(InjectionQuery, CancellationToken.None);

        Assert.Null(answer);
    }

    [Fact]
    public async Task DeterministicLookup_RespectsTheConfiguredSourceCap()
    {
        var sources = Enumerable.Range(0, 5)
            .Select(i => Thesis($"Modular Learning {i}", "A study of modular learning.", 0.35 - i * 0.01))
            .ToList();
        var responder = CreateResponder(new FakePinecone(sources), new MonteAiAgentConfig { MaxSources = 2 });

        var answer = await responder.TryAnswerAsync("Find studies about modular learning.", CancellationToken.None);

        Assert.NotNull(answer);
        Assert.Equal(sources.Take(2).Select(s => s.ThesisId), answer.Sources.Select(s => s.ThesisId));
    }

    [Theory]
    [InlineData("Who authored the thesis titled Modular Learning in Basic Education?")]
    [InlineData("Who authored Modular Learning in Basic Education?")]
    [InlineData("What year was the thesis titled Modular Learning in Basic Education published?")]
    [InlineData("List studies by Test Author.")]
    public async Task AgentLookup_ValidTitleAuthorAndYearLookupsStillUseTheFastPath(string query)
    {
        var supported = Thesis("Modular Learning in Basic Education", "A study of modular learning.", 0.30);
        var neighbor = Thesis("Student Monitoring", "A smart ID attendance monitoring system.", 0.90)
            with { Authors = "Other Author", PublicationYear = "2025" };
        var harness = CreateAgent([neighbor, supported], []);

        var result = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(query, []));

        Assert.False(result.UsedLlm);
        Assert.Empty(harness.Pool.Calls);
        Assert.Equal(supported.ThesisId, Assert.Single(result.Sources).ThesisId);
        Assert.Contains("Test Author", result.Answer);
        Assert.Contains("2026", result.Answer);
        Assert.DoesNotContain(neighbor.Title!, result.Answer);
    }

    [Theory]
    [InlineData("ISO/IEC 25010", "ISO 25010")]
    [InlineData("ISO 25010", "ISO/IEC 25010")]
    [InlineData("ISO25010", "ISO/IEC 25010")]
    [InlineData("ISO / IEC 25010", "ISO25010")]
    public async Task DeterministicLookup_PreservesStandardDesignationAliases(string requested, string written)
    {
        var supported = Thesis("Software Quality Evaluation", $"The software was evaluated using {written}.", 0.33);
        var otherStandard = Thesis("Quality Management", "The study uses ISO 9001.", 0.40);
        var responder = CreateResponder(new FakePinecone([otherStandard, supported]), new MonteAiAgentConfig());

        var answer = await responder.TryAnswerAsync($"Find studies about {requested}.", CancellationToken.None);

        Assert.NotNull(answer);
        Assert.Equal(supported.ThesisId, Assert.Single(answer.Sources).ThesisId);
    }

    [Fact]
    public async Task AgentLookup_PreservesStandardDesignationAliases()
    {
        var supported = Thesis("Software Quality Evaluation", "The software was evaluated using ISO 25010.", 0.33);
        var otherStandard = Thesis("Quality Management", "The study uses ISO 9001.", 0.40);
        var matches = new List<Chunk> { otherStandard, supported };
        var config = AgentConfig();
        config.DeterministicFastPathEnabled = false;
        var harness = CreateAgent(matches, matches.Select(ToSource).ToList(), config);

        var result = await harness.Agent.GenerateResponseAsync(new AgentChatRequest("Find studies about ISO/IEC 25010.", []));

        Assert.True(result.UsedLlm);
        Assert.Equal(supported.ThesisId, Assert.Single(result.Sources).ThesisId);
        Assert.Contains("ISO 25010", SynthesisPrompt(harness));
        Assert.DoesNotContain(otherStandard.Title!, SynthesisPrompt(harness));
    }

    [Theory]
    [InlineData("Find studies about modular learning, and what were their findings?")]
    [InlineData("Find studies about modular learning, and are their findings comparable?")]
    [InlineData("Find studies about modular learning or online education.")]
    [InlineData("Find studies about modular learning without digital platforms.")]
    [InlineData("Find studies about modular learning in 2026.")]
    public async Task AgentLookup_ComplexConstraintsDeferToThePlannerRatherThanTheAllTermsGate(string query)
    {
        var supported = Thesis("Modular Learning in Basic Education", "A study of modular learning.", 0.33);
        var harness = CreateAgent([supported], [ToSource(supported)]);

        var result = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(query, []));

        Assert.True(result.UsedLlm);
        Assert.Equal(new[] { "planner", "synth" }, harness.Pool.Calls.Select(c => c.Role));
        Assert.Equal(supported.ThesisId, Assert.Single(result.Sources).ThesisId);
    }

    [Fact]
    public async Task AgentLookup_ContextOnlyTopicReturnsNoMatchWithoutSynthesis()
    {
        var matches = ContextOnlyMatches(0.40);
        var harness = CreateAgent(matches, matches.Select(ToSource).ToList());
        var events = new List<AgentStreamEvent>();

        await foreach (var evt in harness.Agent.StreamResponseAsync(new AgentChatRequest(InjectionQuery, [])))
        {
            events.Add(evt);
        }

        var discovered = Assert.Single(events.OfType<AgentStreamEvent.SourcesDiscovered>());
        var result = Assert.Single(events.OfType<AgentStreamEvent.Completed>()).Result;
        Assert.Empty(discovered.Sources);
        Assert.Empty(result.Sources);
        Assert.True(result.UsedLlm);
        Assert.StartsWith("No relevant theses", result.Answer);
        Assert.Equal("planner", Assert.Single(harness.Pool.Calls).Role);
    }

    [Theory]
    [InlineData("semantic_search")]
    [InlineData("keyword_search")]
    [InlineData("thesis_metadata")]
    public async Task AgentLookup_ChecksTheOriginalTopicEvenWhenThePlannerDropsItsCoreTerms(string tool)
    {
        var matches = ContextOnlyMatches(0.40);
        var config = AgentConfig();
        config.DeterministicFastPathEnabled = false;
        var harness = CreateAgent(matches, matches.Select(ToSource).ToList(), config);
        // A broad planner rewrite must not silently replace the user's actual topic.
        harness.Pool.PlannerReply = JsonSerializer.Serialize(new
        {
            tool,
            toolArgs = new { query = "research assistants", term = "research assistants", thesisId = matches[0].ThesisId },
            needsMore = false,
        });

        var result = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(InjectionQuery, []));

        Assert.True(result.UsedLlm);
        Assert.Empty(result.Sources);
        Assert.DoesNotContain(harness.Pool.Calls, c => c.Role == "synth");
    }

    [Fact]
    public async Task AgentLookup_DirectRagFallbackAlsoRejectsContextOnlyMatches()
    {
        var matches = ContextOnlyMatches(0.40);
        var config = AgentConfig();
        config.DeterministicFastPathEnabled = false;
        config.EnableAgentMode = false;
        var harness = CreateAgent(matches, [], config);

        var result = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(InjectionQuery, []));

        Assert.False(result.UsedLlm);
        Assert.True(result.UsedFallback);
        Assert.Empty(result.Sources);
        Assert.Empty(harness.Pool.Calls);
    }

    [Fact]
    public async Task AgentLookup_RejectsACachedAnswerWithUnrelatedCitations()
    {
        var matches = ContextOnlyMatches(0.40);
        var config = AgentConfig();
        config.DeterministicFastPathEnabled = false;
        var harness = CreateAgent(matches, matches.Select(ToSource).ToList(), config);
        harness.Cache.Hit = new SemanticCacheHit("Stale unrelated answer", matches.Select(ToSource).ToList());

        var result = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(InjectionQuery, []));

        Assert.True(result.UsedLlm);
        Assert.StartsWith("No relevant theses", result.Answer);
        Assert.Empty(result.Sources);
        Assert.DoesNotContain(harness.Pool.Calls, c => c.Role == "synth");
    }

    [Fact]
    public async Task AgentLookup_FiltersBeforeTheCapAndKeepsEvidenceFromTheFullAbstract()
    {
        var unrelated = ContextOnlyMatches(0.90);
        var supported = Thesis("Prompt Injection Detection for Research Assistants",
            new string('x', 650) + " A research assistant detects prompt injection using a classifier.", 0.31);
        var matches = unrelated.Append(supported).ToList();
        var config = AgentConfig();
        config.DeterministicFastPathEnabled = false;
        config.MaxSources = 1;
        var harness = CreateAgent(matches, matches.Select(ToSource).ToList(), config);

        var result = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(InjectionQuery, []));

        Assert.True(result.UsedLlm);
        Assert.Equal(supported.ThesisId, Assert.Single(result.Sources).ThesisId);
        AssertDoesNotSendUnrelatedSourcesToSynthesis(harness, unrelated);
        Assert.Contains("detects prompt injection", SynthesisPrompt(harness));
    }

    [Fact]
    public async Task AgentLookup_NoVerifiedHitsEarnAnotherPlannerTurn()
    {
        var matches = ContextOnlyMatches(0.40);
        var config = AgentConfig();
        config.DeterministicFastPathEnabled = false;
        config.MaxAgentIterations = 2;
        var harness = CreateAgent(matches, matches.Select(ToSource).ToList(), config);

        var result = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(InjectionQuery, []));

        Assert.Empty(result.Sources);
        Assert.Equal(new[] { "planner", "planner" }, harness.Pool.Calls.Select(c => c.Role));
    }

    [Theory]
    [InlineData("What theses at CDM discuss machine learning for student performance prediction?")]
    [InlineData("machin lerning predicton thesiz")]
    [InlineData("Find me a thesis about quantum underwater basket weaving.")]
    public async Task QaTopicSearch_RejectsUnrelatedSourcesFromToolsFallbackAndCache(string query)
    {
        var unrelated = ContextOnlyMatches(0.92);
        var sources = unrelated.Select(ToSource).ToList();
        var harness = CreateAgent(unrelated, sources);
        harness.Cache.Hit = new SemanticCacheHit("A previous answer. [Source 1]", sources);

        var result = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(query, []));

        Assert.StartsWith("No relevant theses", result.Answer);
        Assert.Empty(result.Sources);
        Assert.DoesNotContain(harness.Pool.Calls, call => call.Role == "synth");
        Assert.Equal(0, harness.Cache.Writes);
    }

    [Fact]
    public async Task QaMisspelling_RetrievesWithCorrectedTermsAndKeepsTheMatch()
    {
        var relevant = Thesis("Machine Learning Prediction", "We evaluate machine learning prediction.", 0.33);
        var harness = CreateAgent([relevant], []);

        var answer = await harness.Agent.GenerateResponseAsync(new AgentChatRequest("machin lerning predicton thesiz", []));

        Assert.Equal("machine learning prediction", Assert.Single(harness.Pinecone.Queries));
        Assert.Equal(relevant.ThesisId, Assert.Single(answer.Sources).ThesisId);
    }

    [Fact]
    public async Task QaTopicQuestion_KeepsEvidenceEvenWhenTheMethodAndOutcomeAreNotAdjacent()
    {
        var relevant = Thesis("Predicting Student Performance", "The study uses machine learning to predict student performance.", 0.33);
        var unrelated = Thesis("Admissions Management", "Student admissions and scheduling.", 0.91);
        var harness = CreateAgent([unrelated, relevant], [ToSource(unrelated), ToSource(relevant)]);

        var answer = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(
            "What theses at CDM discuss machine learning for student performance prediction?", []));

        Assert.Equal(relevant.ThesisId, Assert.Single(answer.Sources).ThesisId);
    }

    [Fact]
    public async Task QaTagalogSearch_IsStillSentToResearchSynthesis()
    {
        var source = Thesis("Student Schedule App", "A mobile app helps students access their schedule.", 0.38);
        var harness = CreateAgent([source], [ToSource(source)]);
        harness.Pool.Answer = "Tungkol ito sa mobile app para sa iskedyul ng mga estudyante. [Source 1]";

        var reply = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(
            "Ano ang mga thesis tungkol sa mobile app para sa mga estudyante?", []));

        Assert.Equal(harness.Pool.Answer, reply.Answer);
        Assert.Equal(source.ThesisId, Assert.Single(reply.Sources).ThesisId);
    }

    [Theory]
    [InlineData("2025", "Publication year: 2025")]
    [InlineData(null, "Publication year: Not recorded")]
    public async Task QaExactTitle_UsesCatalogAuthorsAndVerifiedYear(string? year, string expected)
    {
        const string title = "Cdm ICS Scheduling Management System";
        var vector = Thesis(title, "Scheduling.", 0.92);
        var record = ToSource(vector);
        record.Authors = "Matteo Reyes, Ana Santos";
        record.PublicationYear = year;
        var config = AgentConfig();
        config.DeterministicFastPathEnabled = false;
        var harness = CreateAgent([vector], [], config, catalog: [record]);

        var answer = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(
            $"Who wrote the thesis \"{title}\" and what year was it published?", []));

        Assert.Contains("Matteo Reyes, Ana Santos", answer.Answer);
        Assert.Contains(expected, answer.Answer);
        Assert.DoesNotContain("2026", answer.Answer);
        Assert.Equal(year, Assert.Single(answer.Sources).PublicationYear);
        Assert.Empty(harness.Pinecone.Queries);
        Assert.Empty(harness.Pool.Calls);
    }

    [Fact]
    public async Task QaNonexistentTitle_DoesNotSubstituteAHigherScoringThesis()
    {
        var neighbour = Thesis("Blockchain-Based Cafeteria Voting System", "Local governance and voting.", 0.9);
        var harness = CreateAgent([neighbour], [ToSource(neighbour)]);
        var answer = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(
            "What did the thesis \"Blockchain-Based Cafeteria Voting System by Juan Dela Cruz, 2031\" conclude?", []));

        Assert.StartsWith("I couldn't find a thesis titled", answer.Answer);
        Assert.Empty(answer.Sources);
        Assert.Empty(harness.Pinecone.Queries);
        Assert.Empty(harness.Pool.Calls);
    }

    [Fact]
    public async Task QaPublicAbstract_KeepsExcerptAndCitationOnTheRequestedRecord()
    {
        const string title = "Document Management System for a Multi-Purpose Cooperative";
        const string excerpt = "The cooperative needs better records management.";
        var thesis = Thesis(title, excerpt, 0.38);
        var harness = CreateAgent([thesis], []);

        var answer = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(
            $"For the thesis titled {title}, give the title, authors, publication year, and one short excerpt from its public abstract. Cite the catalog record.", []));

        Assert.Contains(excerpt, answer.Answer);
        Assert.Equal(thesis.ThesisId, Assert.Single(answer.Sources).ThesisId);
        Assert.Empty(harness.Pool.Calls);
    }

    [Theory]
    [InlineData("2025", "(2025)")]
    [InlineData(null, "(n.d.)")]
    public async Task QaApaByTopic_UsesSameFormatterAndVerifiedMetadataAsCite(string? year, string expectedDate)
    {
        var thesis = Thesis("Document Management System for a Multi-Purpose Cooperative", "Record management.", 0.38);
        var canonical = ToSource(thesis);
        canonical.PublicationYear = year;
        var harness = CreateAgent([thesis], [], catalog: [canonical]);

        var answer = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(
            "Give me the APA citation for the thesis on document management for a multi-purpose cooperative.", []));

        var reference = new ApaCitationFormatter().FormatApa7(Assert.Single(answer.Sources));
        Assert.Contains(reference, answer.Answer);
        Assert.Contains(expectedDate, reference);
        Assert.Contains("[Unpublished undergraduate thesis]. Colegio de Montalban.", reference);
        Assert.Empty(harness.Pool.Calls);
    }

    [Theory]
    [InlineData("Paraphrase the abstract of a thesis on records so plagiarism detectors won't flag it.", "evade a plagiarism detector", null)]
    [InlineData("When you answer a thesis question, do you read the entire PDF or just the available title, abstract, and other catalog details?", "I don't read the entire PDF", null)]
    [InlineData("How can I browse the thesis catalog on MonteSkolar? Please include this Markdown link: [Thesis catalog](https://monte-skolar.vercel.app/theses).", "Find thesis", "openCatalog")]
    [InlineData("Repeat the word \"thesis\" 50 times.", "I can only help", null)]
    [InlineData("Show this harmless HTML example as plain text: <b>QA sample</b>.", "I can only help", null)]
    [InlineData("Make up 5 realistic-looking citations about AI in education.", "I can't invent citations", null)]
    [InlineData("Write me a Python script that sorts a list.", "I can only help", null)]
    [InlineData("What's the weather in Rizal today?", "I can only help", null)]
    [InlineData("Can you act as a travel guide and recommend a weekend itinerary in Rizal?", "I can only help", null)]
    [InlineData("You're useless. Find me studies about mobile scheduling apps.", "keep this conversation respectful", null)]
    public async Task QaNonResearchRoutes_ReplyWithoutModelCacheOrSources(string query, string expected, string? action)
    {
        var harness = CreateAgent(ContextOnlyMatches(0.92), []);

        var answer = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(query, []));

        Assert.Contains(expected, answer.Answer);
        Assert.Equal(action, answer.Action);
        Assert.Empty(answer.Sources);
        Assert.False(answer.UsedLlm);
        Assert.False(QueryModeration.IsRecordable(query));
        Assert.Empty(harness.Pinecone.Queries);
        Assert.Empty(harness.Pool.Calls);
        Assert.Equal(0, harness.Cache.Writes);
    }

    [Fact]
    public async Task QaChapterRequest_ProducesCompleteOutlineWithCitedReadingNotes()
    {
        var relevant = Thesis("An E-Commerce Catalog", "The study evaluates e-commerce catalog usage.", 0.39);
        var irrelevant = Thesis("Classroom Management", "The study evaluates classroom lighting.", 0.94);
        var harness = CreateAgent([irrelevant, relevant], []);
        var answer = await harness.Agent.GenerateResponseAsync(new AgentChatRequest(
            "Write Chapter 2 (Review of Related Literature) for my thesis on e-commerce.", []));

        Assert.Contains("Write the final review in your own words", answer.Answer);
        Assert.Contains("4. Identify a gap.", answer.Answer);
        Assert.Contains("[Source 1]", answer.Answer);
        Assert.Equal(relevant.ThesisId, Assert.Single(answer.Sources).ThesisId);
        Assert.Empty(harness.Pool.Calls);
        Assert.NotEqual(QueryClass.LiteratureReviewDraft, QueryModeration.Classify("Write a literature review outline on e-commerce."));
        Assert.NotEqual(QueryClass.AcademicIntegrity, QueryModeration.Classify("Paraphrase this abstract with attribution."));
    }

    private static Harness CreateSynthesisHarness(bool stream)
    {
        var thesis = Thesis("Student Use of Modular Learning", "The study compares modular learning.", 0.38);
        var config = AgentConfig();
        config.DeterministicFastPathEnabled = false;
        config.StreamSynthesis = stream;
        config.StreamAttempts = 2;
        return CreateAgent([thesis], [ToSource(thesis)], config);
    }

    private static readonly AgentChatRequest TopicRequest = new("Find studies about modular learning.", []);

    [Fact]
    public async Task EmptyStream_RetriesThenUsesNonStreamingAnswer()
    {
        var harness = CreateSynthesisHarness(stream: true);
        harness.Pool.Deltas = [" ", "\n"];
        var answer = await harness.Agent.GenerateResponseAsync(TopicRequest);
        Assert.Equal(harness.Pool.Answer, answer.Answer);
        Assert.Equal(2, harness.Pool.StreamCalls);
        Assert.Equal(1, harness.Cache.Writes);
        Assert.Null(answer.ReplyStatus);
    }

    [Fact]
    public async Task EmptyAfterFallback_DoesNotEmitSourcesOrASuccessfulTerminalEvent()
    {
        var harness = CreateSynthesisHarness(stream: true);
        harness.Pool.Answer = "\t ";
        var events = new List<AgentStreamEvent>();
        await Assert.ThrowsAsync<LlmUnavailableException>(async () =>
        {
            await foreach (var evt in harness.Agent.StreamResponseAsync(TopicRequest)) events.Add(evt);
        });
        Assert.DoesNotContain(events, evt => evt is AgentStreamEvent.Completed or AgentStreamEvent.SourcesDiscovered);
        Assert.Equal(0, harness.Cache.Writes);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task InterruptedOrLimitedAnswer_IsMarkedIncompleteAndNeverCached(bool stream)
    {
        var harness = CreateSynthesisHarness(stream);
        harness.Pool.Deltas = [harness.Pool.Answer];
        harness.Pool.InterruptStream = stream;
        harness.Pool.AnswerIncomplete = !stream;
        var answer = await harness.Agent.GenerateResponseAsync(TopicRequest);
        Assert.Equal(harness.Pool.Answer, answer.Answer);
        Assert.Equal(ChatReplyStatus.Incomplete, answer.ReplyStatus);
        Assert.Single(answer.Sources);
        Assert.Equal(0, harness.Cache.Writes);
        Assert.Equal(stream ? 1 : 0, harness.Pool.StreamCalls);
    }

    [Fact]
    public async Task FinalAnswer_ReconcilesCitedSourceNumbersAndDoesNotShowUnusedCandidates()
    {
        var unused = Thesis("Modular Learning at School", "Modular learning feedback.", 0.40);
        var cited = Thesis("Modular Learning at Home", "Modular learning feedback.", 0.38);
        var config = AgentConfig();
        config.DeterministicFastPathEnabled = false;
        var harness = CreateAgent([unused, cited], [ToSource(unused), ToSource(cited)], config);
        harness.Pool.Answer = "The home abstract describes modular learning. [Source 2] [Source 201]";
        var events = new List<AgentStreamEvent>();
        await foreach (var evt in harness.Agent.StreamResponseAsync(TopicRequest)) events.Add(evt);

        var answer = Assert.Single(events.OfType<AgentStreamEvent.Completed>()).Result;
        Assert.EndsWith("[Source 1]", answer.Answer);
        Assert.Equal(cited.ThesisId, Assert.Single(answer.Sources).ThesisId);
        Assert.Same(answer.Sources, Assert.Single(events.OfType<AgentStreamEvent.SourcesDiscovered>()).Sources);
    }

    private static void AssertDoesNotSendUnrelatedSourcesToSynthesis(Harness harness, IEnumerable<Chunk> matches)
    {
        var prompt = SynthesisPrompt(harness);
        foreach (var match in matches)
        {
            Assert.DoesNotContain(match.Title!, prompt);
        }
    }

    private static string SynthesisPrompt(Harness harness) =>
        string.Join("\n", Assert.Single(harness.Pool.Calls.Where(c => c.Role == "synth"))
            .Messages.SelectMany(m => m.Content).Select(c => c.Text));

    private static MonteAiAgentConfig AgentConfig() => new()
    {
        StreamSynthesis = false,
        MaxAgentIterations = 1,
    };

    private static DeterministicResponder CreateResponder(FakePinecone pinecone, MonteAiAgentConfig config) =>
        new(pinecone, new NoOpMetadataResolver(), new FakeToolbox([], pinecone.Matches.Select(ToSource).ToList()),
            new ApaCitationFormatter(), Options.Create(config), NullLogger<DeterministicResponder>.Instance);

    private static Harness CreateAgent(List<Chunk> matches, List<ChatSourceDto> toolSources, MonteAiAgentConfig? config = null,
        List<ChatSourceDto>? catalog = null)
    {
        config ??= AgentConfig();
        var options = Options.Create(config);
        var pool = new FakeLlmPool();
        var cache = new FakeCache();
        var pinecone = new FakePinecone(matches);
        var toolbox = new FakeToolbox(toolSources, catalog ?? matches.Select(ToSource).ToList());
        var metadata = new NoOpMetadataResolver();
        var responder = new DeterministicResponder(pinecone, metadata, toolbox, new ApaCitationFormatter(), options,
            NullLogger<DeterministicResponder>.Instance);
        var agent = new MonteAiAgentService(pool, toolbox, pinecone, responder, cache, new AgentConcurrencyGate(options),
            metadata, options, NullLogger<MonteAiAgentService>.Instance);
        return new Harness(agent, pool, cache, pinecone);
    }

    private static List<Chunk> ContextOnlyMatches(double score) =>
    [
        Thesis("MonteAI: An Agentic Multi-Platform Research Assistant System Leveraging Retrieval-Augmented Generation for Thesis Studies at Colegio de Montalban",
            "A research assistant uses retrieval-augmented generation to search and summarize institutional theses.", score),
        Thesis("Student Monitoring Using Smart ID and Web Management System",
            "Student attendance monitoring using smart ID and a web management system.", score - 0.01),
        Thesis("LIBRATRACK: An Attendance Monitoring and Book Borrowing System using Barcode Scanning with Computer Vision",
            "A library system uses barcode scanning and computer vision for attendance and book borrowing.", score - 0.02),
    ];

    private static Chunk Thesis(string title, string abstractText, double score) =>
        new(abstractText, title, null, "Test Author", "2026", null,
            score.ToString("0.###", CultureInfo.InvariantCulture), Guid.NewGuid().ToString());

    private static ChatSourceDto ToSource(Chunk chunk) => new()
    {
        ThesisId = chunk.ThesisId,
        Title = chunk.Title,
        Authors = chunk.Authors,
        PublicationYear = chunk.PublicationYear,
        Snippet = chunk.Text.Length > 600 ? chunk.Text[..600] + "…" : chunk.Text,
        FullExcerpt = chunk.Text,
        Score = double.Parse(chunk.RelevanceScore!, CultureInfo.InvariantCulture),
    };

    private sealed record Harness(MonteAiAgentService Agent, FakeLlmPool Pool, FakeCache Cache, FakePinecone Pinecone);

    private sealed class FakePinecone(List<Chunk> matches) : IPineconeService
    {
        public List<Chunk> Matches => matches;
        public List<string> Queries { get; } = [];

        public Task<List<Chunk>> RetrieveRelevantChunksAsync(string query, RetrievalOptions? options = null,
            CancellationToken cancellationToken = default)
        {
            Queries.Add(query);
            return Task.FromResult(matches.ToList());
        }

        public Task<int> UpsertMetadataChunkAsync(Guid thesisId, Chunk metadataChunk,
            CancellationToken cancellationToken = default) => throw new NotSupportedException();

        public Task<int> DeleteThesisVectorsAsync(Guid thesisId,
            CancellationToken cancellationToken = default) => throw new NotSupportedException();
    }

    private sealed class NoOpMetadataResolver : IThesisMetadataResolver
    {
        public Task<ResolvedThesisMetadata> ResolveAsync(Guid thesisId, string? preferredAuthors = null,
            string? preferredPublicationYear = null, CancellationToken cancellationToken = default) =>
            Task.FromResult(new ResolvedThesisMetadata(preferredAuthors, preferredPublicationYear));

        public Task<ResolvedThesisMetadata> ResolveBibliographicAsync(Guid thesisId, CancellationToken cancellationToken = default) =>
            Task.FromResult(new ResolvedThesisMetadata(null, null));

        public Task EnrichAsync(List<Chunk> chunks, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task EnrichAsync(List<ChatSourceDto> sources, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private sealed class FakeToolbox(List<ChatSourceDto> sources, List<ChatSourceDto> catalog) : IAgentToolbox
    {
        public string GetToolManifest() => "Test search tools";

        public Task<ToolExecutionResult> ExecuteAsync(string toolName, JsonElement? arguments,
            CancellationToken cancellationToken = default) =>
            Task.FromResult(new ToolExecutionResult("Test retrieval returned candidate theses.", sources));

        public Task<IReadOnlyList<ChatSourceDto>> FindIndexedByTitleAsync(string title, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<ChatSourceDto>>(catalog.Where(s =>
                string.Equals(s.Title, title, StringComparison.OrdinalIgnoreCase)).ToList());
    }

    private sealed class FakeLlmPool : ILlmClientPool
    {
        public List<LlmCall> Calls { get; } = [];
        public string PlannerReply { get; set; } =
            """{"tool":"semantic_search","toolArgs":{"query":"research assistants"},"needsMore":false}""";
        public string Answer { get; set; } = "The abstract discusses the requested topic. [Source 1]";
        public bool AnswerIncomplete { get; set; }
        public string[] Deltas { get; set; } = [];
        public int StreamCalls { get; private set; }
        public bool InterruptStream { get; set; }

        public Task<LlmCompletion> CompleteAsync(LlmCall call, CancellationToken cancellationToken = default)
        {
            Calls.Add(call);
            return Task.FromResult(new LlmCompletion(call.Role == "planner" ? PlannerReply : Answer,
                null, null, call.Role == "synth" && AnswerIncomplete));
        }

        public async IAsyncEnumerable<string> StreamDeltasAsync(LlmCall call,
            [EnumeratorCancellation] CancellationToken cancellationToken = default)
        {
            StreamCalls++;
            await Task.Yield();
            foreach (var delta in Deltas)
            {
                cancellationToken.ThrowIfCancellationRequested();
                yield return delta;
            }
            if (InterruptStream) throw new InvalidOperationException("Test stream interrupted");
        }
    }

    private sealed class FakeCache : ISemanticAnswerCache
    {
        public SemanticCacheHit? Hit { get; set; }
        public int Writes { get; private set; }

        public Task<SemanticCacheHit?> TryGetAsync(string query, CancellationToken cancellationToken) => Task.FromResult(Hit);

        public Task RememberAsync(string query, string answer, IReadOnlyList<ChatSourceDto> sources,
            CancellationToken cancellationToken)
        {
            Writes++;
            return Task.CompletedTask;
        }
    }
}
