import { Check, Minus, X } from "lucide-react";
import type { ThesisResponseDto } from "@monteai/types";
import { formatPhtDate, formatPhtTime } from "@monteai/utils";
import { buildThesisReviewTimeline } from "./reviewTimeline";

interface ThesisReviewTimelineProps {
  thesis: ThesisResponseDto;
  className?: string;
  showTime?: boolean;
}

export function ThesisReviewTimeline({ thesis, className = "", showTime = false }: ThesisReviewTimelineProps) {
  const milestones = buildThesisReviewTimeline(thesis);

  return (
    <ol aria-label="Review milestones" className={className}>
      {milestones.map((step, index) => {
        const next = milestones[index + 1];
        const current = step.state === "current";
        const isRejected = step.status === "Rejected";
        const date = step.date ? formatPhtDate(step.date) : "";
        const time = step.date && (showTime || step.status === "Scheduled") ? formatPhtTime(step.date) : "";
        const description = date ? [date, time].filter(Boolean).join(" · ")
          : step.state === "upcoming" ? "Not reached"
          : step.state === "skipped" ? "No defense required"
          : step.status === "Scheduled" ? "No defense date recorded"
          : step.state === "completed" ? "Completed"
          : "";
        const marker = isRejected ? "bg-error/10 text-error ring-1 ring-inset ring-error/50"
          : current ? "bg-surface text-primary ring-2 ring-inset ring-primary"
          : step.state === "completed" ? "bg-primary text-on-primary"
          : "bg-surface-container text-on-surface-variant";

        return (
          <li key={step.status} aria-current={current ? "step" : undefined} className="relative flex items-start gap-3 pb-4 last:pb-0">
            {next && (
              <span aria-hidden="true" className={`absolute bottom-0 left-3.5 top-3.5 w-px -translate-x-1/2 ${next.state === "upcoming" ? "bg-outline-variant" : "bg-primary/55"}`} />
            )}
            <span aria-hidden="true" className={`relative z-10 grid size-7 shrink-0 place-items-center rounded-full ${marker}`}>
              {isRejected ? <X className="h-4 w-4" />
                : step.state === "completed" || (step.status === "Indexed" && current) ? <Check className="h-4 w-4" />
                : step.state === "skipped" ? <Minus className="h-3.5 w-3.5" />
                : <span className={`size-2 rounded-full ${current ? "bg-primary" : "bg-outline-variant"}`} />}
            </span>
            <div className="min-w-0 flex-1 pt-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className={`text-sm leading-5 ${current ? `font-semibold ${isRejected ? "text-error" : "text-primary"}` : step.state === "completed" ? "font-medium text-on-surface" : "text-on-surface-variant"}`}>{step.label}</p>
                {current && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${isRejected ? "bg-error/10 text-error" : "bg-primary/10 text-primary"}`}>Current</span>}
              </div>
              {description && <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">{description}</p>}
              {step.venue && (
                <p className="mt-0.5 text-xs leading-relaxed text-on-surface-variant wrap-break-word">{step.venue}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
