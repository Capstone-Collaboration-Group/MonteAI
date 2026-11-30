import { TutorialStepTitle } from "./TutorialPrimitives";

export default function Troubleshooting() {
  return (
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
  );
}
