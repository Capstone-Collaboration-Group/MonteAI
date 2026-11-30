import type { ReactNode } from "react";

type TutorialSectionFrameProps = {
  id: string;
  title: string;
  children: ReactNode;
};

export function TutorialSectionFrame({
  id,
  title,
  children,
}: TutorialSectionFrameProps) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-3xl bg-surface-container-low/50 px-4 py-10 sm:px-6 sm:py-12"
      aria-labelledby={`${id}-heading`}
    >
      <header className="mb-7">
        <h2
          id={`${id}-heading`}
          className="text-2xl font-bold text-on-surface sm:text-3xl"
        >
          {title}
        </h2>
        <div className="mt-4 h-1 w-16 rounded-full bg-primary" />
      </header>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

type TutorialStepTitleProps = {
  number: number;
  children: ReactNode;
};

export function TutorialStepTitle({
  number,
  children,
}: TutorialStepTitleProps) {
  return (
    <h3 className="flex items-center gap-3 text-lg font-semibold text-on-surface sm:text-xl">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-container font-bold text-on-primary-container">
        {number}
      </span>
      {children}
    </h3>
  );
}
