import { BookOpen, Lightbulb, Quote } from "lucide-react";

const overviewCards = [
  {
    title: "Getting Started",
    description: "Access MonteAI and start your first conversation.",
    icon: BookOpen,
  },
  {
    title: "Effective Querying",
    description: "Learn to ask questions that get accurate, relevant results.",
    icon: Lightbulb,
  },
  {
    title: "Citing Sources",
    description: "Properly attribute AI-assisted research in your work.",
    icon: Quote,
  },
];

export default function TutorialHero() {
  return (
    <section
      aria-labelledby="tutorial-hero-heading"
      className="relative isolate overflow-hidden rounded-3xl bg-primary px-5 py-10 sm:px-8 sm:py-14"
    >
      <div
        aria-hidden="true"
        className="absolute -right-20 -top-28 -z-10 h-64 w-64 rounded-full bg-primary-container/60 sm:h-80 sm:w-80"
      />
      <div className="mx-auto max-w-4xl text-center">
        <span className="inline-flex rounded-full border border-on-primary/25 bg-on-primary/10 px-4 py-1.5 text-sm font-semibold text-on-primary">
          Tutorial & Guide
        </span>
        <h1
          id="tutorial-hero-heading"
          className="mx-auto mt-5 max-w-3xl text-3xl font-bold leading-tight text-on-primary sm:text-4xl md:text-5xl"
        >
          How to use MonteAI Effectively
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-on-primary/85 sm:text-lg sm:leading-8">
          Learn how to effectively use MonteAI for your research — from asking
          the right questions to citing sources properly.
        </p>
        <div className="mx-auto mt-7 h-1 w-16 rounded-full bg-status-pending" />

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {overviewCards.map(({ title, description, icon: Icon }) => (
            <article
              key={title}
              className="rounded-2xl border border-outline-variant/60 bg-surface p-5 text-left shadow-sm"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-lg font-semibold text-on-surface">
                {title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-on-surface-variant">
                {description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
