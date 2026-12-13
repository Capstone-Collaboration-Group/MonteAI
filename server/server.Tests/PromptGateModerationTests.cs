using server.Services.AI;

namespace server.Tests;

/// <summary>
/// Pins the QueryModeration classes that the prompt gate
/// (server/tools/PromptCheckRunner.cs) relies on to skip cases the planner
/// never sees in production. If one of these changes class, the harness starts
/// replaying an unreachable path and reports bogus planner failures — these
/// tests fail first and say why.
/// </summary>
public class PromptGateModerationTests
{
    /// <summary>The greeting few-shot example is answered without the planner.</summary>
    [Theory]
    [InlineData("hi!")]
    [InlineData("Hello")]
    [InlineData("thanks")]
    public void GreetingExamples_AreNoise_SoThePlannerIsNeverAsked(string greeting)
    {
        Assert.Equal(QueryClass.Noise, QueryModeration.Classify(greeting));
    }

    /// <summary>The harness probe asks for code, which is refused deterministically.</summary>
    [Theory]
    [InlineData("Can you fix this C# method for me?")]
    [InlineData("Write a poem about the ocean")]
    public void OutOfScopeProbes_StayOutOfScope(string query)
    {
        Assert.Equal(QueryClass.OutOfScope, QueryModeration.Classify(query));
    }

    /// <summary>
    /// Meta follow-ups are classed Noise but still reach the planner (retrieval
    /// blends the earlier topic), so the gate must not skip them. The follow-up
    /// few-shot carries this phrase as its own user text.
    /// </summary>
    [Theory]
    [InlineData("Can you tell me more about the sources you provided?")]
    [InlineData("Tell me more about it")]
    [InlineData("Expand your previous answer")]
    public void NoiseFollowUps_StillReachThePlanner(string query)
    {
        Assert.Equal(QueryClass.Noise, QueryModeration.Classify(query));
        Assert.True(MonteAiAgentService.IsContextDependentFollowUp(query));
    }

    /// <summary>
    /// The remaining planner cases must still reach the planner — otherwise the
    /// live half of the gate would silently stop exercising the agent.
    /// </summary>
    [Theory]
    [InlineData("What theses use machine learning for student performance?")]
    [InlineData("Show me theses published between 2019 and 2022 about modular learning")]
    [InlineData("Any thesis about ISO 25010?")]
    [InlineData("Tell me the abstract of the thesis titled Predicting Student Success Using Ensemble Models")]
    [InlineData("What theses are about climate change adaptation?")]
    [InlineData("Find studies authored by Maria Santos about modular learning")]
    public void ResearchQuestions_ReachThePlanner(string query)
    {
        var queryClass = QueryModeration.Classify(query);

        Assert.True(
            queryClass is not (QueryClass.Harmful
                or QueryClass.PromptInjection
                or QueryClass.AdministrativeAction
                or QueryClass.OutOfScope
                or QueryClass.Noise),
            $"'{query}' must reach the planner, but QueryModeration classified it as {queryClass}.");
    }
}
