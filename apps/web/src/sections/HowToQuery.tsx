import { TutorialSectionFrame, TutorialStepTitle } from "./TutorialPrimitives";

export default function HowToQuery() {
  return (
    <TutorialSectionFrame id="how-to-query" title="How to Query Effectively">
      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={1}>
          Be Specific & Contextual
        </TutorialStepTitle>
        <p className="leading-relaxed text-on-surface-variant">
          MonteAI searches thesis <strong>metadata</strong> (titles, authors,
          abstracts, years, institutes). The more context you provide, the
          better the results.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-error/30 bg-error-container/35 p-4">
            <h4 className="mb-2 font-semibold text-error">❌ Too Vague</h4>
            <ul className="list-disc list-inside space-y-1 text-sm text-error">
              <li>"Find studies about AI"</li>
              <li>"Show me theses on education"</li>
              <li>"What about climate change?"</li>
            </ul>
          </div>
          <div className="rounded-xl border border-primary/25 bg-surface-container-low p-4">
            <h4 className="mb-2 font-semibold text-primary">
              ✅ Specific & Contextual
            </h4>
            <ul className="list-disc list-inside space-y-1 text-sm text-on-surface-variant">
              <li>
                "Find studies on{" "}
                <strong>gamification in computer science education</strong> for
                undergraduate students"
              </li>
              <li>
                "Show me <strong>IoT-based smart irrigation</strong> theses from
                the <strong>ICS program</strong> (2022–2024)"
              </li>
              <li>
                "What are the{" "}
                <strong>student benefits of cloud platforms</strong> in{" "}
                <strong>remote learning</strong> contexts?"
              </li>
            </ul>
          </div>
        </div>
      </article>

      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={2}>
          Use Natural Language Questions
        </TutorialStepTitle>
        <p className="leading-relaxed text-on-surface-variant">
          MonteAI understands natural language. Ask like you would ask a
          research librarian:
        </p>
        <ul className="list-disc list-inside space-y-2 pl-4 text-sm leading-6 text-on-surface-variant sm:text-base">
          <li>
            <strong>Comparative:</strong> "Compare the methodologies used in
            recent machine learning theses for crop disease detection"
          </li>
          <li>
            <strong>Gap analysis:</strong> "What research gaps exist in studies
            about student engagement in online learning?"
          </li>
          <li>
            <strong>Trend identification:</strong> "What are the emerging topics
            in computer science theses from 2023–2024?"
          </li>
          <li>
            <strong>Methodology search:</strong> "Find theses that used
            mixed-methods approach for evaluating educational apps"
          </li>
        </ul>
      </article>

      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={3}>
          Leverage Follow-up & Expand
        </TutorialStepTitle>
        <p className="leading-relaxed text-on-surface-variant">
          Each AI response has two powerful actions:
        </p>
        <ul className="list-disc list-inside space-y-3 pl-4 text-sm leading-6 text-on-surface-variant sm:text-base">
          <li>
            <strong>Expand</strong> — Click to get more detail, examples, and
            depth on the same topic.
            <br />
            <span className="text-sm text-on-surface-variant">
              Use when the answer is good but you need more depth.
            </span>
          </li>
          <li>
            <strong>Cite</strong> — Opens APA 7th edition formatted citations
            for all sources used.
            <br />
            <span className="text-sm text-on-surface-variant">
              Use when writing your literature review or bibliography.
            </span>
          </li>
        </ul>
        <div className="rounded-xl border border-primary/25 bg-primary-container p-4">
          <p className="text-sm text-on-primary-container">
            <strong>Pro tip:</strong> After an Expand, you can Expand again for
            even more depth. The agent maintains full conversation context.
          </p>
        </div>
      </article>

      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={4}>
          Filter by Program (Library Tab)
        </TutorialStepTitle>
        <p className="leading-relaxed text-on-surface-variant">
          In the <strong>Library</strong> tab, use the{" "}
          <strong>Filter Results</strong> button to narrow theses by program
          (ICS, BSED, BEED, etc.). This filters at the database level before
          search.
        </p>
      </article>
    </TutorialSectionFrame>
  );
}
