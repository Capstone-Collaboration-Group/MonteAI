import { TutorialSectionFrame, TutorialStepTitle } from "./TutorialPrimitives";

export default function TipsBestPractices() {
  return (
    <TutorialSectionFrame
      id="tips-best-practices"
      title="Tips & Best Practices"
    >
      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={1}>Chat Management</TutorialStepTitle>
        <ul className="list-disc list-inside space-y-2 pl-4 text-sm leading-6 text-on-surface-variant sm:text-base">
          <li>
            <strong>Pin important chats</strong> — keeps them at the top of your
            history
          </li>
          <li>
            <strong>Rename sessions</strong> — use descriptive titles like
            "Literature Review: Gamification in CS"
          </li>
          <li>
            <strong>Delete stale chats</strong> — keeps your sidebar clean and
            focused
          </li>
          <li>
            <strong>One topic per chat</strong> — switching topics mid-chat
            confuses context
          </li>
        </ul>
      </article>

      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={2}>
          Query Refinement Strategies
        </TutorialStepTitle>
        <div className="space-y-3">
          <p className="text-on-surface-variant">
            If results aren't what you expected, try:
          </p>
          <ul className="list-disc list-inside space-y-2 pl-4 text-sm leading-6 text-on-surface-variant sm:text-base">
            <li>
              <strong>Add program filter:</strong> "ICS theses only" or "BSED
              program"
            </li>
            <li>
              <strong>Narrow timeframe:</strong> "from 2023 onwards" or "last 2
              years"
            </li>
            <li>
              <strong>Specify methodology:</strong> "qualitative studies",
              "experimental design", "case study"
            </li>
            <li>
              <strong>Use synonyms:</strong> "student engagement" → "learner
              participation", "academic involvement"
            </li>
            <li>
              <strong>Break complex queries:</strong> Ask 2–3 focused questions
              instead of one massive one
            </li>
          </ul>
        </div>
      </article>

      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={3}>
          Mobile App Specific Tips
        </TutorialStepTitle>
        <ul className="list-disc list-inside space-y-2 pl-4 text-sm leading-6 text-on-surface-variant sm:text-base">
          <li>
            <strong>Center "+" tab</strong> — tap to instantly start a fresh
            chat from anywhere
          </li>
          <li>
            <strong>Sidebar drawer</strong> — swipe from left or tap menu for
            recent chats, schedules, research group
          </li>
          <li>
            <strong>Pull to refresh</strong> — available on Home, Library, Chat,
            Announcements, Schedules
          </li>
          <li>
            <strong>Offline-first</strong> — recent chats cached; new messages
            sync when online
          </li>
        </ul>
      </article>

      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={4}>
          Common Research Workflows
        </TutorialStepTitle>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low p-4">
            <h4 className="mb-2 font-semibold text-on-surface">
              Literature Review
            </h4>
            <ol className="list-decimal list-inside space-y-1 text-sm leading-6 text-on-surface-variant">
              <li>Query: "Find recent studies on [topic]"</li>
              <li>Review sources → open full theses</li>
              <li>Click Cite → Copy All</li>
              <li>Verify in Zotero/Mendeley</li>
            </ol>
          </div>
          <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low p-4">
            <h4 className="mb-2 font-semibold text-on-surface">
              Research Gap Analysis
            </h4>
            <ol className="list-decimal list-inside space-y-1 text-sm leading-6 text-on-surface-variant">
              <li>Query: "What gaps exist in [topic] research?"</li>
              <li>Use Expand for deeper analysis</li>
              <li>Cross-reference with Library filter</li>
              <li>Document findings for proposal</li>
            </ol>
          </div>
          <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low p-4">
            <h4 className="mb-2 font-semibold text-on-surface">
              Methodology Selection
            </h4>
            <ol className="list-decimal list-inside space-y-1 text-sm leading-6 text-on-surface-variant">
              <li>Query: "Compare methodologies for [topic]"</li>
              <li>Note common approaches in your field</li>
              <li>Filter Library by your program</li>
              <li>Read full theses for details</li>
            </ol>
          </div>
          <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low p-4">
            <h4 className="mb-2 font-semibold text-on-surface">
              Thesis Topic Ideation
            </h4>
            <ol className="list-decimal list-inside space-y-1 text-sm leading-6 text-on-surface-variant">
              <li>Query: "Emerging topics in [field] 2023–2024"</li>
              <li>Browse recent theses in Library</li>
              <li>Identify underexplored angles</li>
              <li>Discuss with advisor</li>
            </ol>
          </div>
        </div>
      </article>

      <article
        id="troubleshooting"
        className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6"
      >
        <TutorialStepTitle number={5}>Troubleshooting</TutorialStepTitle>
        <dl className="space-y-4 text-sm leading-6 text-on-surface-variant sm:text-base">
          <div>
            <dt className="font-semibold">"No relevant theses found"</dt>
            <dd className="mt-1 pl-4">
              Run{" "}
              <code className="rounded bg-surface-container-high px-1.5 py-0.5">
                --diagnose-index
              </code>{" "}
              on server; likely needs{" "}
              <code className="rounded bg-surface-container-high px-1.5 py-0.5">
                --reingest-all
              </code>
            </dd>
          </div>
          <div>
            <dt className="font-semibold">"Abstract not available"</dt>
            <dd className="mt-1 pl-4">
              Run{" "}
              <code className="rounded bg-surface-container-high px-1.5 py-0.5">
                --repair-abstracts
              </code>{" "}
              then{" "}
              <code className="rounded bg-surface-container-high px-1.5 py-0.5">
                --reingest-all
              </code>
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Rate limited / breaker open</dt>
            <dd className="mt-1 pl-4">
              Wait 30–60s; the circuit breaker auto-resets. Check Azure OpenAI
              quota.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Mobile app won't install</dt>
            <dd className="mt-1 pl-4">
              Enable "Install unknown apps" for your browser/file manager;
              requires Android 8+
            </dd>
          </div>
        </dl>
      </article>
    </TutorialSectionFrame>
  );
}
