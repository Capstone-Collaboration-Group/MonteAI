// packages/ui/src/components/Thesis/AnnotationSidebar.tsx

import { useState } from "react";
import {
  Trash2,
  CheckCircle,
  Circle,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  BadgeCheck,
  Pencil,
} from "lucide-react";
import type {
  AnnotationResponseDto,
  ResolveAnnotationDto,
} from "@monteai/types";
import { Button } from "../Button";

interface AnnotationSidebarProps {
  annotations: AnnotationResponseDto[];
  unresolvedCount: number;
  resolvedCount: number;
  isResolving: boolean;
  /** Admin-only: reveals the Approve action on comments awaiting approval. */
  canApprove?: boolean;
  isApproving?: boolean;
  onApprove?: (annotationId: string) => void;
  /**
   * Admin bulk action: publishes every pending comment on this version in one
   * click. Rendered in the header whenever there is something to approve, so
   * the admin never has to approve a thesis's comments one by one.
   */
  onApproveAll?: () => void;
  /**
   * Per-comment delete gate (default: allowed). Students may only remove
   * their own comments — anything authored by faculty, program heads or
   * admins is theirs alone to delete, so the trash action stays hidden.
   */
  canDeleteAnnotation?: (annotation: AnnotationResponseDto) => boolean;
  /**
   * The viewer's own comment that may still be edited in place — only the
   * text is replaced (the highlight stays put), and only while it's pending
   * (approval roles — Admin / Program Head: any of their own). Rendered with
   * an inline Edit action.
   */
  editableAnnotation?: AnnotationResponseDto | null;
  /** True while the in-place edit request is in flight — Save is disabled. */
  isUpdating?: boolean;
  onEdit?: (annotationId: string, comment: string) => void;
  onResolve: (
    annotationId: string,
    dto: ResolveAnnotationDto
  ) => void;
  onDelete: (annotationId: string) => void;
  onJumpToPage: (page: number) => void;
  /**
   * Role gate for the general-note composer — the SAME gate as the PDF
   * highlight popup (adviser / faculty / program head / admin; students
   * never see it). Kept separate from the popup gate so the footer can swap
   * to an edit hint once the one-comment cap is used up.
   */
  canAddNote?: boolean;
  /** The viewer already used their one comment on this version — swap the box for a hint. */
  noteLimitReached?: boolean;
  /** True while the create request is in flight — Post is disabled. */
  isCreating?: boolean;
  /** Posts a general note (no highlight anchor) on the active version. */
  onAddNote?: (comment: string) => void;
}

/** Legacy documents carry no status and count as approved. */
function isPending(annotation: AnnotationResponseDto) {
  return (annotation.status ?? "approved") === "pending";
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function AnnotationCard({
  annotation,
  isResolving,
  canApprove = false,
  isApproving = false,
  canDelete = true,
  isEditable = false,
  isUpdating = false,
  onApprove,
  onEdit,
  onResolve,
  onDelete,
  onJumpToPage,
}: {
  annotation: AnnotationResponseDto;
  isResolving: boolean;
  canApprove?: boolean;
  isApproving?: boolean;
  canDelete?: boolean;
  /** This specific comment may be edited in place by the current viewer. */
  isEditable?: boolean;
  isUpdating?: boolean;
  onApprove?: (annotationId: string) => void;
  onEdit?: (annotationId: string, comment: string) => void;
  onResolve: (
    annotationId: string,
    dto: ResolveAnnotationDto
  ) => void;
  onDelete: (annotationId: string) => void;
  onJumpToPage: (page: number) => void;
}) {
  const [resolverNote, setResolverNote] = useState("");
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(annotation.comment);
  const pending = isPending(annotation);
  // A general note (posted from the panel footer, no highlight) carries no
  // anchor: no highlighted text and no valid page — its card shows no Page
  // chip and nothing to jump to.
  const isGeneralNote =
    !annotation.highlightedText || annotation.pageNumber <= 0;

  const handleStartEdit = () => {
    setDraft(annotation.comment);
    setEditing(true);
  };

  const handleCancelEdit = () => {
    setDraft(annotation.comment);
    setEditing(false);
  };

  const handleSaveEdit = () => {
    const next = draft.trim();
    if (!next || isUpdating) return;
    onEdit?.(annotation.id, next);
    setEditing(false);
  };

  const handleResolveToggle = () => {
    if (annotation.isResolved) {
      onResolve(annotation.id, { isResolved: false });
    } else {
      setShowNoteInput((prev) => !prev);
    }
  };

  const handleConfirmResolve = () => {
    onResolve(annotation.id, {
      isResolved: true,
      resolverNote: resolverNote.trim() || undefined,
    });

    setShowNoteInput(false);
    setResolverNote("");
  };

  return (
    <div
      className={`min-w-0 rounded-xl border p-4 transition-colors ${
        annotation.isResolved
          ? "border-outline-variant bg-surface opacity-70"
          : "border-outline-variant bg-white"
      }`}
    >
      {/* Page tag + date (general notes have no anchor — no chip) */}
      <div className="mb-2 flex min-w-0 items-center justify-between gap-2">
        {!isGeneralNote && (
          <Button
            type="button"
            onClick={() => onJumpToPage(annotation.pageNumber)}
            className="flex shrink-0 items-center gap-1 rounded-md bg-surface-container-low px-2 py-0.5 text-xs font-medium text-on-surface-variant transition-colors hover:bg-outline-variant hover:text-primary"
          >
            Page {annotation.pageNumber}
            <ArrowRight className="h-3 w-3" />
          </Button>
        )}

        <span className="shrink-0 text-xs text-outline">
          {formatDate(annotation.createdAt)}
        </span>
      </div>

      {/* Awaiting admin approval — only the admin and the author see this card */}
      {pending && (
        <span className="mb-2 inline-flex w-fit items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
          Pending approval
        </span>
      )}

      {/* Highlighted text */}
      {annotation.highlightedText && (
        <blockquote className="mb-2 min-w-0 break-words border-l-2 border-secondary pl-3 text-xs italic text-on-surface-variant">
          "{annotation.highlightedText}"
        </blockquote>
      )}

      {/* Comment — swaps to an inline editor while the author edits in place */}
      {editing ? (
        <div className="mb-3 min-w-0">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            aria-label="Edit comment"
            className="w-full min-w-0 resize-none rounded-lg border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary"
          />

          <div className="mt-1.5 flex min-w-0 gap-2">
            <button
              type="button"
              onClick={handleSaveEdit}
              disabled={isUpdating || !draft.trim()}
              className="flex-1 rounded-lg bg-primary py-1.5 text-xs font-semibold text-white transition-colors hover:bg-on-surface disabled:opacity-60"
            >
              {isUpdating ? "Saving…" : "Save"}
            </button>

            <button
              type="button"
              onClick={handleCancelEdit}
              disabled={isUpdating}
              className="flex-1 rounded-lg border border-outline-variant bg-white py-1.5 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-low disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <p className="mb-3 min-w-0 break-words text-sm text-on-surface">
          {annotation.comment}
          {annotation.editedAt && (
            <span className="ml-1 text-xs italic text-outline">edited</span>
          )}
        </p>
      )}

      {/* Resolver note */}
      {annotation.isResolved && annotation.resolverNote && (
        <p className="mb-3 min-w-0 break-words text-xs text-outline">
          <span className="font-medium">Note:</span>{" "}
          {annotation.resolverNote}
        </p>
      )}

      {/* Resolve note input */}
      {showNoteInput && (
        <div className="mb-3 min-w-0">
          <textarea
            value={resolverNote}
            onChange={(e) => setResolverNote(e.target.value)}
            placeholder="Optional note on how this was addressed…"
            rows={2}
            className="w-full min-w-0 resize-none rounded-lg border border-outline-variant bg-surface px-3 py-2 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary"
          />

          <button
            type="button"
            onClick={handleConfirmResolve}
            disabled={isResolving}
            className="mt-1.5 w-full rounded-lg bg-primary py-1.5 text-xs font-semibold text-white transition-colors hover:bg-on-surface disabled:opacity-60"
          >
            {isResolving ? "Saving…" : "Mark as Resolved"}
          </button>
        </div>
      )}

      {/* Actions */}
      <div className="flex min-w-0 items-center justify-between gap-2">
        {isEditable && !editing && (
          <button
            type="button"
            onClick={handleStartEdit}
            className="flex min-w-0 items-center gap-1.5 rounded-md border border-outline-variant bg-white px-2 py-1 text-xs font-semibold text-primary transition-colors hover:bg-surface-container-low"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>
        )}

        {canApprove && pending && (
          <button
            type="button"
            onClick={() => onApprove?.(annotation.id)}
            disabled={isApproving}
            className="flex min-w-0 items-center gap-1.5 rounded-md bg-primary px-2 py-1 text-xs font-semibold text-white transition-colors hover:bg-on-surface disabled:opacity-60"
          >
            <BadgeCheck className="h-3.5 w-3.5 shrink-0" />
            {isApproving ? "Approving…" : "Approve"}
          </button>
        )}

        <button
          type="button"
          onClick={handleResolveToggle}
          className={`flex min-w-0 items-center gap-1.5 text-xs font-medium transition-colors ${
            annotation.isResolved
              ? "text-outline hover:text-primary"
              : "text-green-700 hover:text-green-800"
          }`}
        >
          {annotation.isResolved ? (
            <>
              <CheckCircle className="h-3.5 w-3.5 shrink-0" />
              Resolved
            </>
          ) : (
            <>
              <Circle className="h-3.5 w-3.5 shrink-0" />
              Mark resolved
            </>
          )}
        </button>

        {canDelete && (
          <button
            type="button"
            onClick={() => onDelete(annotation.id)}
            aria-label="Delete annotation"
            className="shrink-0 rounded-md p-1 text-outline transition-colors hover:bg-error-container hover:text-error"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function AnnotationSidebar({
  annotations,
  unresolvedCount,
  resolvedCount,
  isResolving,
  canApprove = false,
  isApproving = false,
  canDeleteAnnotation = () => true,
  editableAnnotation = null,
  isUpdating = false,
  onApprove,
  onApproveAll,
  onEdit,
  onResolve,
  onDelete,
  onJumpToPage,
  canAddNote = false,
  noteLimitReached = false,
  isCreating = false,
  onAddNote,
}: AnnotationSidebarProps) {
  const [showResolved, setShowResolved] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");

  const handlePostNote = () => {
    const next = noteDraft.trim();
    if (!next || isCreating || !onAddNote) return;
    onAddNote(next);
    // Cleared immediately: the live listener repaints the list, and a failed
    // create toasts from the page's onError (the draft is gone either way —
    // same tradeoff the highlight popup makes).
    setNoteDraft("");
  };

  const unresolved = annotations.filter((a) => !a.isResolved);
  const resolved = annotations.filter((a) => a.isResolved);
  const pendingCount = annotations.filter((a) => isPending(a)).length;
  const canApproveAll = canApprove && pendingCount > 0 && !!onApproveAll;

  return (
    <div className="flex h-full min-w-0 flex-col">
      <div className="border-b border-outline-variant px-5 py-4">
        <h2 className="font-sans text-base font-semibold text-on-surface">
          Review Comments
        </h2>

        <div className="mt-1 flex gap-3 text-xs text-outline">
          <span>
            <span className="font-semibold text-amber-600">
              {unresolvedCount}
            </span>{" "}
            unresolved
          </span>

          <span>
            <span className="font-semibold text-green-700">
              {resolvedCount}
            </span>{" "}
            resolved
          </span>
        </div>

        {/* One click publishes every pending comment on this version. */}
        {canApproveAll && (
          <button
            type="button"
            onClick={onApproveAll}
            disabled={isApproving}
            className="mt-3 flex w-full min-w-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-on-surface disabled:opacity-60"
          >
            <BadgeCheck className="h-4 w-4 shrink-0" />
            {isApproving
              ? "Approving…"
              : `Approve all (${pendingCount})`}
          </button>
        )}
      </div>

      <div className="flex-1 min-w-0 overflow-y-auto px-4 py-4">
        {annotations.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm font-medium text-on-surface-variant">
              No comments yet
            </p>

            <p className="mt-1 text-xs text-outline">
              Select text in the PDF, or write a general note below, to add a
              comment.
            </p>
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-3">
            {unresolved.map((a) => (
              <AnnotationCard
                key={a.id}
                annotation={a}
                isResolving={isResolving}
                canApprove={canApprove}
                isApproving={isApproving}
                canDelete={canDeleteAnnotation(a)}
                isEditable={editableAnnotation?.id === a.id}
                isUpdating={isUpdating}
                onEdit={onEdit}
                onApprove={onApprove}
                onResolve={onResolve}
                onDelete={onDelete}
                onJumpToPage={onJumpToPage}
              />
            ))}

            {resolved.length > 0 && (
              <div className="mt-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowResolved((p) => !p)}
                  className="flex w-full min-w-0 items-center justify-between gap-2 py-2 text-xs font-semibold uppercase tracking-wide text-outline transition-colors hover:text-primary"
                >
                  <span>Resolved ({resolved.length})</span>

                  {showResolved ? (
                    <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  )}
                </button>

                {showResolved && (
                  <div className="flex min-w-0 flex-col gap-3">
                    {resolved.map((a) => (
                      <AnnotationCard
                        key={a.id}
                        annotation={a}
                        isResolving={isResolving}
                        canApprove={canApprove}
                        isApproving={isApproving}
                        canDelete={canDeleteAnnotation(a)}
                        isEditable={editableAnnotation?.id === a.id}
                        isUpdating={isUpdating}
                        onEdit={onEdit}
                        onApprove={onApprove}
                        onResolve={onResolve}
                        onDelete={onDelete}
                        onJumpToPage={onJumpToPage}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── General note composer (no highlight needed) ──────────────────
          Pinned below the scrollable list so it's always reachable. Same
          role gate as the PDF popup; once the one-comment cap is used the
          box is replaced by a pointer to the in-place Edit action. */}
      {canAddNote && (
        <div className="shrink-0 border-t border-outline-variant bg-white px-4 py-3">
          {noteLimitReached ? (
            <p className="min-w-0 break-words text-xs text-on-surface-variant">
              You've already left your one comment on this version — use{" "}
              <span className="font-semibold text-primary">Edit</span> on it to
              change what you wrote.
            </p>
          ) : (
            <>
              <textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                rows={3}
                aria-label="Add a general note"
                placeholder="Add a note to the manuscript — no highlight needed…"
                className="w-full min-w-0 resize-none rounded-lg border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary"
              />

              <button
                type="button"
                onClick={handlePostNote}
                disabled={isCreating || !noteDraft.trim()}
                className="mt-1.5 w-full rounded-lg bg-primary py-1.5 text-xs font-semibold text-white transition-colors hover:bg-on-surface disabled:opacity-60"
              >
                {isCreating ? "Posting…" : "Post note"}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}