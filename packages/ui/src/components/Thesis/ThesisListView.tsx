// packages/ui/src/components/Thesis/ThesisListView.tsx
import { useState } from "react";
import { FileText, LayoutGrid, List, LoaderCircle, MoreHorizontal } from "lucide-react";
import type { ThesisSummary, ThesisStatus, ThesisActionType, SubmitterRole } from "@monteai/types";
import { StatusBadge } from "./StatusBadge";
import { ThesisDates } from "./ThesisDates";
import { Dropdown } from "../common/Dropdown";
import { Button } from "../Button"; // <-- Imported your reusable Button
import { EmptyState } from "../common/EmptyState";

// ── Submitter badge (admin-side registry) ───────────────────────────────────
// Student / Faculty / Admin — resolved server-side from the uploader's role
// table, so faculty submissions are distinguishable from admin archival
// uploads (both carry no research group). Undefined (legacy fixtures) reads
// as "Student", matching the server's fallback.
const SUBMITTER_STYLES: Record<SubmitterRole, string> = {
  Student: "bg-surface-container-high text-on-surface-variant",
  Faculty: "bg-amber-50 text-amber-700",
  Admin: "bg-primary/10 text-primary",
};

function SubmitterChip({ role }: { role: SubmitterRole }) {
  return (
    <span
      className={`ml-2 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${SUBMITTER_STYLES[role]}`}
    >
      {role}
    </span>
  );
}

interface ThesisAction {
  label: string;
  action: ThesisActionType;
  className: string;
}

/**
 * Admin-only marker that this thesis' authors are hidden from MonteAI while
 * still being listed in the catalog (the two scopes are deliberately different).
 */
function WithheldChip() {
  return (
    <span
      title="Author names are not sent to MonteAI, its embeddings or its search index."
      className="ml-2 inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700"
    >
      Authors withheld
    </span>
  );
}

/**
 * Shown on the row whose approve / reindex / status / visibility request is in
 * flight. Approve and reindex run a real server-side ingest (embed + upsert),
 * so the row can sit unchanged for a few seconds — without this the admin sees
 * nothing until the "Done" banner appears, and can fire the action twice.
 */
function ProcessingChip() {
  return (
    <span
      role="status"
      className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700"
    >
      <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden="true" />
      Processing
    </span>
  );
}

const ACTIONS_BY_STATUS: Record<ThesisStatus, ThesisAction[]> = {
  pending: [
    { label: "Approve", action: "approve", className: "text-status-approved hover:bg-status-approved/10" },
    { label: "Request Revision", action: "revision", className: "text-amber-600 hover:bg-amber-600/10" },
    { label: "Reject", action: "reject", className: "text-error hover:bg-error/10" },
  ],
  scheduled: [
    { label: "Approve", action: "approve", className: "text-status-approved hover:bg-status-approved/10" },
    { label: "Request Revision", action: "revision", className: "text-amber-600 hover:bg-amber-600/10" },
    { label: "Reject", action: "reject", className: "text-error hover:bg-error/10" },
  ],
  revision: [
    { label: "Approve", action: "approve", className: "text-status-approved hover:bg-status-approved/10" },
    { label: "Reject", action: "reject", className: "text-error hover:bg-error/10" },
  ],
  approved: [
    { label: "Request Revision", action: "revision", className: "text-amber-600 hover:bg-amber-600/10" },
    { label: "Reject", action: "reject", className: "text-error hover:bg-error/10" },
    // Reindex re-runs metadata-only ingestion — only offered once the thesis
    // is already past moderation (admin-gated via allowedActions; desktop only).
    { label: "Reindex", action: "reindex", className: "text-primary hover:bg-primary/10" },
  ],
  rejected: [
    { label: "Approve", action: "approve", className: "text-status-approved hover:bg-status-approved/10" },
    { label: "Request Revision", action: "revision", className: "text-amber-600 hover:bg-amber-600/10" },
  ],
  indexed: [
    { label: "Reject", action: "reject", className: "text-error hover:bg-error/10" },
    { label: "Request Revision", action: "revision", className: "text-amber-600 hover:bg-amber-600/10" },
    { label: "Reindex", action: "reindex", className: "text-primary hover:bg-primary/10" },
  ],
};

// Status-independent full-CRUD actions. They are appended to the per-status
// moderation list and gated by allowedActions like everything else — desktop
// passes "edit"/"delete" only for Admin sessions; web/mobile never pass them.
const CRUD_ACTIONS: ThesisAction[] = [
  { label: "Edit details", action: "edit", className: "text-primary hover:bg-primary/10" },
  // Label is rewritten per row (withhold vs. un-hide) in ActionMenu below.
  { label: "Withhold author names", action: "authorsVisibility", className: "text-primary hover:bg-primary/10" },
  { label: "Delete", action: "delete", className: "text-error hover:bg-error/10" },
];

interface ThesisListViewProps {
  theses: ThesisSummary[];
  emptyMessage?: string;
  isLoading?: boolean;
  loadingMessage?: string;
  onSelect?: (thesisId: string) => void;
  onAction?: (thesisId: string, action: ThesisActionType) => void;
  defaultView?: "list" | "grid";
  allowedActions?: ThesisActionType[];
  /** Render the Student / Faculty / Admin submitter chip beside the status. */
  showSubmitter?: boolean;
  /**
   * Thesis whose catalogue operation (approve / reindex / status / author
   * visibility) is in flight. Its row is tinted, carries a "Processing" chip
   * and swaps the action menu for a spinner, so the admin can see WHICH thesis
   * is working and cannot queue a second request on it.
   */
  pendingThesisId?: string | null;
}

function ActionMenu({
  thesis,
  onAction,
  allowedActions,
  busy = false,
}: {
  thesis: ThesisSummary;
  onAction?: (thesisId: string, action: ThesisActionType) => void;
  allowedActions: ThesisActionType[];
  busy?: boolean;
}) {
  const actions = [
    ...(ACTIONS_BY_STATUS[thesis.status.toLowerCase() as ThesisStatus] ?? []),
    ...CRUD_ACTIONS,
  ]
    .filter((a) => allowedActions.includes(a.action))   // ← gate by role here
    .map((a) =>
      a.action === "authorsVisibility"
        ? {
            ...a,
            label: thesis.authorsWithheld
              ? "Allow MonteAI to use author names"
              : "Withhold author names from MonteAI",
          }
        : a,
    );

  if (actions.length === 0) return null;

  // The operation is already running: show the spinner instead of the menu so
  // the same request cannot be fired twice (the server would just 409/duplicate
  // the ingest) and the row's busy state has an obvious anchor.
  if (busy) {
    return (
      <span
        className="inline-flex items-center justify-center p-1.5 text-amber-600"
        role="status"
        aria-label={`${thesis.title} is processing`}
      >
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
      </span>
    );
  }

  return (
    <Dropdown
      placement="bottom-right"
      trigger={
        <Button
          variant="ghost"
          aria-label={`Actions for ${thesis.title}`}
          className="!p-1.5 text-on-surface-variant hover:bg-surface-container hover:text-primary"
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      }
    >
      {actions.map(({ label, action, className }) => (
        <button
          key={action}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAction?.(thesis.id, action);
          }}
          className={`w-full px-4 py-2 text-left text-sm font-medium transition-colors ${className}`}
        >
          {label}
        </button>
      ))}
    </Dropdown>
  );
}

export function ThesisListView({
  theses,
  emptyMessage = "No theses are available.",
  isLoading = false,
  loadingMessage = "Loading theses…",
  onSelect,
  onAction,
  defaultView = "list",
  allowedActions = [],
  showSubmitter = false,
  pendingThesisId = null,
}: ThesisListViewProps) {
  const [view, setView] = useState<"list" | "grid">(defaultView);

  // The withholding state only means something to whoever can change it
  // (Admin desktop). The public catalog keeps showing the names untouched.
  const canToggleVisibility = allowedActions.includes("authorsVisibility");

  return (
    <div className="rounded-2xl border border-outline-variant bg-surface">
      <div className="flex items-center justify-between border-b border-outline-variant px-6 py-5">
        <h3 className="font-sans text-lg font-semibold text-on-surface">
          Manuscript Registry
        </h3>

        <div className="flex items-center gap-1 rounded-lg bg-surface-container p-1">
          <Button
            variant="ghost"
            aria-label="Grid view"
            aria-pressed={view === "grid"}
            onClick={() => setView("grid")}
            className={`!rounded-md !p-1.5 ${view === "grid"
              ? "bg-surface text-primary shadow-sm hover:bg-surface hover:text-primary"
              : "text-on-surface-variant hover:bg-surface-container-high"
              }`}
          >
            <LayoutGrid className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            aria-label="List view"
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
            className={`!rounded-md !p-1.5 ${view === "list"
              ? "bg-surface text-primary shadow-sm hover:bg-surface hover:text-primary"
              : "text-on-surface-variant hover:bg-surface-container-high"
              }`}
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div
          className="flex min-h-48 items-center justify-center gap-2 px-6 py-12 text-sm text-on-surface-variant"
          role="status"
          aria-live="polite"
        >
          <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
          {loadingMessage}
        </div>
      ) : theses.length === 0 ? (
        <EmptyState
          className="m-6"
          icon={<FileText aria-hidden="true" className="h-10 w-10" />}
          title="No theses to display"
          description={emptyMessage}
        />
      ) : view === "list" ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                <th className="px-6 py-3 font-medium">Title</th>
                <th className="px-6 py-3 font-medium">Authors</th>
                <th className="px-6 py-3 font-medium">Status</th>
                <th className="whitespace-nowrap px-6 py-3 font-medium">Record dates</th>
                <th className="px-6 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {theses.map((thesis) => {
                const isBusy = thesis.id === pendingThesisId;
                return (
                  <tr
                    key={thesis.id}
                    aria-busy={isBusy || undefined}
                    className={`border-t border-outline-variant transition-colors ${
                      isBusy
                        ? "bg-amber-50/60"
                        : "cursor-pointer hover:bg-surface-container-low"
                    }`}
                    onClick={() => {
                      if (!isBusy) onSelect?.(thesis.id);
                    }}
                  >
                    <td className="px-6 py-4">
                      <p className="font-medium text-on-surface">{thesis.title}</p>
                      <p className="text-xs text-on-surface-variant">{thesis.institute}</p>
                    </td>
                    <td className="px-6 py-4 text-sm text-on-surface-variant">
                      {(thesis.authors ?? []).join(", ")}
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={thesis.status} />
                      {showSubmitter && (
                        <SubmitterChip role={thesis.submitterRole ?? "Student"} />
                      )}
                      {canToggleVisibility && thesis.authorsWithheld && <WithheldChip />}
                      {isBusy && <ProcessingChip />}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm text-on-surface-variant">
                      <ThesisDates thesis={thesis} />
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div onClick={(e) => e.stopPropagation()}>
                        <ActionMenu
                          thesis={thesis}
                          onAction={onAction}
                          allowedActions={allowedActions}
                          busy={isBusy}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3">
          {theses.map((thesis) => {
            const isBusy = thesis.id === pendingThesisId;
            return (
              <button
                key={thesis.id}
                type="button"
                disabled={isBusy}
                aria-busy={isBusy || undefined}
                onClick={() => onSelect?.(thesis.id)}
                className={`flex flex-col gap-3 rounded-xl border p-4 text-left transition-colors ${
                  isBusy
                    ? "cursor-wait border-amber-300 bg-amber-50/60"
                    : "border-outline-variant hover:border-primary hover:bg-surface-container-low/50"
                }`}
              >
                <span className="flex flex-wrap items-center gap-1">
                  <StatusBadge status={thesis.status} className="w-fit" />
                  {showSubmitter && (
                    <SubmitterChip role={thesis.submitterRole ?? "Student"} />
                  )}
                  {canToggleVisibility && thesis.authorsWithheld && <WithheldChip />}
                  {isBusy && <ProcessingChip />}
                </span>
                <p className="font-medium leading-snug text-on-surface">{thesis.title}</p>
                <p className="text-xs text-on-surface-variant">{thesis.institute}</p>
                <div className="mt-auto text-xs text-on-surface-variant">
                  <ThesisDates thesis={thesis} />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
