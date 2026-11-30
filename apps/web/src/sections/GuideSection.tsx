import type { ReactNode } from "react";

export interface GuideSectionProps {
  id: string;
  title: string;
  description?: string;
  icon: ReactNode;
  children: ReactNode;
}

export function GuideSection({
  id,
  title,
  description,
  icon,
  children,
}: GuideSectionProps) {
  return (
    <section
      id={id}
      className="scroll-mt-24 space-y-6 py-10"
      aria-labelledby={`${id}-heading`}
    >
      <div>
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary">
            {icon}
          </span>
          <h2
            id={`${id}-heading`}
            className="text-2xl font-bold text-on-surface sm:text-3xl"
          >
            {title}
          </h2>
        </div>
        {description && (
          <p className="mt-3 max-w-3xl leading-7 text-on-surface-variant">
            {description}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}
