import { TutorialSectionFrame, TutorialStepTitle } from "./TutorialPrimitives";

export default function GettingStarted() {
  return (
    <TutorialSectionFrame id="getting-started" title="Getting Started with MonteAI">
      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={1}>Access MonteAI</TutorialStepTitle>
        <p className="leading-relaxed text-on-surface-variant">
          MonteAI is available through the{" "}
          <strong>MonteSkolar web portal</strong> at{" "}
          <code className="break-all rounded bg-surface-container-high px-1.5 py-0.5 font-mono text-sm">
            monteai.pnm.edu.ph
          </code>
          . You can also access it via the{" "}
          <strong>MonteSkolar mobile app</strong> (Android) for on-the-go
          research assistance.
        </p>
        <ul className="list-disc space-y-2 pl-5 leading-relaxed text-on-surface-variant">
          <li>
            <strong>Web:</strong> Log in with your institutional credentials
            (Firebase authentication)
          </li>
          <li>
            <strong>Mobile:</strong> Download the APK from the{" "}
            <a
              href="/download-app"
              className="font-semibold text-primary underline underline-offset-2 hover:text-primary-container"
            >
              Download App page
            </a>{" "}
            and install on Android
          </li>
          <li>
            <strong>Authentication:</strong> Use your student/faculty email to
            sign in — no separate account needed
          </li>
        </ul>
      </article>

      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={2}>Start a New Chat</TutorialStepTitle>
        <p className="leading-relaxed text-on-surface-variant">
          Once logged in, click the <strong>"+ New Chat"</strong> button
          (center tab on mobile, sidebar on web) to begin a fresh conversation.
          MonteAI remembers your chat history — you can pin, rename, or delete
          sessions from the chat menu.
        </p>
        <div className="rounded-xl border border-primary/20 bg-primary/10 p-4 text-primary">
          <p className="text-sm leading-6">
            <strong>Tip:</strong> Each chat session maintains its own context.
            Start a new chat when switching research topics to keep responses
            focused.
          </p>
        </div>
      </article>

      <article className="space-y-4 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
        <TutorialStepTitle number={3}>Ask Your First Question</TutorialStepTitle>
        <p className="leading-relaxed text-on-surface-variant">
          Type your research question in the input bar and press Enter or click
          Send. MonteAI will:
        </p>
        <ol className="list-decimal space-y-2 pl-5 leading-relaxed text-on-surface-variant">
          <li>Analyze your query and search the thesis database</li>
          <li>
            Retrieve relevant thesis metadata (titles, authors, abstracts,
            years)
          </li>
          <li>Synthesize a comprehensive answer with source citations</li>
          <li>Display source theses as clickable cards for deep diving</li>
        </ol>
      </article>
    </TutorialSectionFrame>
  );
}
