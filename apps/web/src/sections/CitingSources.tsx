import { TutorialSectionFrame, TutorialStepTitle } from "./TutorialPrimitives";

export default function CitingSources() {
  return (
    <TutorialSectionFrame id="citing-sources" title="Citing Sources Properly">
      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={1}>
          How MonteAI Cites Sources
        </TutorialStepTitle>
        <p className="leading-relaxed text-on-surface-variant">
          Every MonteAI response includes a <strong>Sources</strong> section
          listing the theses used to generate the answer. Each source shows:
          thesis title, authors, publication year, and institute.
        </p>
        <p className="leading-relaxed text-on-surface-variant">
          Click any source to open the full thesis viewer where you can read the
          abstract, view metadata, and (if available) access the PDF.
        </p>
      </article>

      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={2}>
          APA 7th Edition Citations
        </TutorialStepTitle>
        <p className="leading-relaxed text-on-surface-variant">
          Click the <strong>"Cite"</strong> button on any AI message to generate
          properly formatted APA 7th edition references. The citation modal
          provides:
        </p>
        <ul className="list-disc space-y-2 pl-5 leading-relaxed text-on-surface-variant">
          <li>Individual copy buttons per citation</li>
          <li>"Copy All" button for batch copying</li>
          <li>Formatted references ready for your bibliography</li>
        </ul>
        <div className="break-words rounded-xl border border-outline-variant/70 bg-surface-container-low p-4 font-mono text-xs leading-6 text-on-surface sm:text-sm">
          {`Dela Cruz, J. M., Santos, A. R., & Reyes, K. L. (2024). AI-driven student performance prediction using ensemble learning. [Unpublished undergraduate thesis]. Colegio de Montalban.`}
        </div>
      </article>

      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={3}>
          Academic Integrity Guidelines
        </TutorialStepTitle>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-primary/20 bg-primary/10 p-4">
            <h4 className="mb-2 font-semibold text-primary">
              ✅ Encouraged Uses
            </h4>
            <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-on-surface-variant">
              <li>
                Using MonteAI to <strong>discover relevant theses</strong> for
                your literature review
              </li>
              <li>
                Reading AI-generated{" "}
                <strong>summaries to identify papers</strong> worth reading in
                full
              </li>
              <li>
                Using the <strong>Cite feature</strong> to generate accurate
                APA references
              </li>
              <li>
                Asking for <strong>methodology comparisons</strong> or{" "}
                <strong>research gap identification</strong>
              </li>
            </ul>
          </div>
          <div className="rounded-xl border border-error/30 bg-error-container/30 p-4">
            <h4 className="mb-2 font-semibold text-error">❌ Avoid</h4>
            <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-on-surface-variant">
              <li>Copying AI responses verbatim as your own writing</li>
              <li>
                Citing MonteAI as a source —{" "}
                <strong>cite the original theses instead</strong>
              </li>
              <li>
                Using AI summaries without{" "}
                <strong>verifying against the full thesis</strong>
              </li>
              <li>
                Treating AI-generated content as peer-reviewed evidence
              </li>
            </ul>
          </div>
        </div>
      </article>

      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={4}>
          Recommended Citation Workflow
        </TutorialStepTitle>
        <ol className="list-decimal space-y-2 pl-5 leading-relaxed text-on-surface-variant">
          <li>Ask MonteAI your research question</li>
          <li>
            Review the <strong>Sources</strong> — click through to read full
            abstracts/PDFs
          </li>
          <li>
            Click <strong>Cite</strong> → <strong>Copy All</strong> for
            formatted APA references
          </li>
          <li>Paste into your reference manager (Zotero, Mendeley, etc.)</li>
          <li>
            <strong>Verify each citation</strong> against the original thesis
            before submitting
          </li>
        </ol>
        <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low p-4">
          <p className="text-sm leading-6 text-on-surface-variant">
            <strong>Disclaimer:</strong> MonteAI may provide inaccurate info.
            Always verify key citations from primary sources.
          </p>
        </div>
      </article>
    </TutorialSectionFrame>
  );
}
