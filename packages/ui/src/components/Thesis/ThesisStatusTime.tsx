import type { ThesisResponseDto, ViewerRole } from "@monteai/types";
import { HamburgerButton } from "../common/Hamburger";
import { ThesisReviewTimeline } from "./ThesisReviewTimeline";

interface ThesisStatusTimelineProps {
  thesis: ThesisResponseDto;
  role: ViewerRole;
  isCollapsed: boolean;
  onToggle: () => void;
}

export function ThesisStatusTimeline({
  thesis,
  role,
  isCollapsed,
  onToggle,
}: ThesisStatusTimelineProps) {
  const isReviewer = role === "adviser" || role === "faculty" || role === "program_head" || role === "admin";

  return (
    <aside
      className={`flex shrink-0 flex-col border-r border-outline-variant bg-surface transition-all duration-300 ${
        isCollapsed ? "w-12" : "w-64"
      }`}
    >
      {isCollapsed ? (
        /* ── Collapsed ── */
        <div
          role="button"
          aria-label="Expand panel"
          onClick={onToggle}
          className="flex flex-1 cursor-pointer flex-col items-center py-4 transition-colors hover:bg-surface-container-low"
        >
          <HamburgerButton
            isOpen={false}
            onToggle={onToggle}
            size="sm"
            onClick={(e) => e.stopPropagation()}
          />
          <div className="flex flex-1 items-center justify-center">
            <span
              className="text-xs font-semibold uppercase tracking-widest text-outline"
              style={{
                writingMode: "vertical-rl",
                transform: "rotate(180deg)",
              }}
            >
              Timeline
            </span>
          </div>
        </div>
      ) : (
        /* ── Expanded ── */
        <div className="flex flex-1 flex-col overflow-y-auto">
          {/* Header row with hamburger */}
          <div className="flex items-center justify-between border-b border-outline-variant px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-outline">
              Timeline
            </span>
            <HamburgerButton isOpen={true} onToggle={onToggle} size="sm" />
          </div>

          <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-5">
            {/* Mode indicator */}
            <div className="rounded-lg bg-surface-container-low px-3 py-2">
              <p className="text-xs font-semibold text-on-surface-variant">
                {isReviewer ? "Reviewer Mode" : "View Only"}
              </p>
              <p className="mt-0.5 text-xs text-outline">
                {isReviewer ? "Reviewer Mode (enabled)" : "View only"}
              </p>
            </div>

            {/* Thesis title */}
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-outline">
                Thesis Status Timeline
              </p>
              <p className="text-xs font-medium leading-snug text-on-surface line-clamp-2">
                {thesis.title ?? "Untitled"}
              </p>
            </div>

            <ThesisReviewTimeline thesis={thesis} showTime />

            {/* Reviewer notes */}
            {isReviewer && (
              <div className="rounded-lg border border-outline-variant bg-surface px-3 py-3">
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-semibold text-on-surface">
                    Reviewer Notes (Private)
                  </p>
                </div>
                <p className="mt-1 text-xs text-outline">
                  Only you can see these notes
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
