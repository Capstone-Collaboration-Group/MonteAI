import { useState, useCallback } from "react";
import { ArrowLeft } from "lucide-react";
import { AnnotationEditLockedError, AnnotationLimitError } from "@monteai/api";
import type {
  ThesisService,
  FacultyService,
  ProgramHeadService,
  AdminService,
  ScheduleService,
  AnnotationService,
  PanelistScheduleService,
} from "@monteai/api";
import type {
  AnnotationResponseDto,
  CreateAnnotationDto,
  ResolveAnnotationDto,
  ViewerRole,
} from "@monteai/types";
import { normalizeThesisStatus } from "@monteai/types";
import {
  useThesisVersions,
  useAnnotationsLive,
  useCreateAnnotationLive,
  useUpdateAnnotationLive,
  useApproveAnnotationLive,
  useApproveAllAnnotationsLive,
  useResolveAnnotationLive,
  useDeleteAnnotationLive,
  useGenerateProceedings,
  useThesis,
  useVersionFileUrl,
  usePanelistPool,
  useCreateSchedule,
  useAuth,
  useDeleteThesisVersion,
} from "@monteai/hooks";
import { getApiErrorMessage, getApiErrorStatus } from "@monteai/utils";
import { toast } from "../components/toast";
import { ConfirmDialog, ErrorState } from "../components/common";
import { Button } from "../components/Button";
import { ThesisPDFViewerLayout } from "../components/Thesis";

export type { ViewerRole } from "@monteai/types";

interface ThesisPDFViewerProps {
  thesisId: string;
  thesisService: ThesisService;
  /** Firestore-backed annotation store — annotations are never saved in the DB. */
  annotationService: AnnotationService;
  facultyService: FacultyService;
  programHeadService: ProgramHeadService;
  adminService: AdminService;
  scheduleService: ScheduleService;
  /** Preferred panelist-pool source — includes managed Panelist/Guest accounts. */
  panelistScheduleService?: PanelistScheduleService;
  role?: ViewerRole;
  /** Signed-in student holds the "Leader" position in their own group. */
  isGroupLeader?: boolean;
  /** The user's research-group id — must match thesis.groupId for ownership. */
  currentGroupId?: string | null;
  /** Hides the "Schedule For Defense" action (default: shown). The web
   *  passes false for ProgramHead — schedule editing is desktop-only. */
  canSchedule?: boolean;
  onBack?: () => void;
  onSubmitRevision?: () => void;
}

const ANNOTATOR_ROLES: ViewerRole[] = [
  "adviser",
  "faculty",
  "program_head",
  "admin",
];

// Viewer vocabulary → the profile role stamped on the comment. The stamp
// decides whether a comment is created "pending" (needs an Admin's or Program
// Head's approval) or already "approved" (Admin, ProgramHead — both hold
// approval powers). "adviser" is never produced by toViewerRole; it's treated
// as a reviewer like faculty.
const VIEWER_ROLE_TO_PROFILE_ROLE: Record<ViewerRole, string> = {
  adviser: "Faculty",
  faculty: "Faculty",
  program_head: "ProgramHead",
  admin: "Admin",
  student: "Student",
};

function hasBlobErrorResponse(error: unknown): error is { response: { data: Blob } } {
  if (typeof error !== "object" || error === null || !("response" in error))
    return false;

  const response = error.response;
  return (
    typeof response === "object" &&
    response !== null &&
    "data" in response &&
    response.data instanceof Blob
  );
}

async function getProceedingsErrorMessage(
  error: unknown,
  fallback: string
): Promise<string> {
  if (!hasBlobErrorResponse(error))
    return getApiErrorMessage(error, fallback);

  const body = await error.response.data.text();
  if (!body.trim()) return fallback;

  try {
    const payload: unknown = JSON.parse(body);
    if (typeof payload === "object" && payload !== null) {
      const message =
        ("Message" in payload && payload.Message) ||
        ("message" in payload && payload.message);
      if (typeof message === "string" && message.trim()) return message.trim();
    }
  } catch {
    return body.trim();
  }

  return getApiErrorMessage(error, fallback);
}

/** Shortens a comment for the delete-confirmation copy. */
function truncate(text: string, max: number) {
  const clean = text.trim().replace(/\s+/g, " ");
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function ThesisPDFViewerPage({
  thesisId,
  thesisService,
  annotationService,
  facultyService,
  programHeadService,
  adminService,
  scheduleService,
  panelistScheduleService,
  role = "student",
  isGroupLeader = false,
  currentGroupId = null,
  canSchedule = true,
  onBack,
  onSubmitRevision,
}: ThesisPDFViewerProps) {
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  // Comment deletion is destructive and has no undo, so the trash button only
  // stages the id here — the actual Firestore delete runs after confirmation.
  const [deleteCommentId, setDeleteCommentId] = useState<string | null>(null);

  const { user } = useAuth();
  // Ownership checks compare against the identity that authors comments — the
  // annotation service knows it (mock mode reports its own constant uid).
  const currentUid =
    annotationService.currentReviewerId?.() ?? user?.uid ?? null;

  const thesisQuery = useThesis(thesisService, thesisId);
  const { thesis } = thesisQuery;
  const canLoadVersions = thesis !== null && !thesisQuery.isError;

  // ── Self-review guard ────────────────────────────────────────────────
  // A faculty member must never hold reviewer powers over the manuscript THEY
  // submitted: opening their own thesis downgrades them to the student
  // vocabulary — view-only + owner actions (no annotations, no reviewer mode,
  // no approval powers, no Schedule button; "Submit a Revised Version" shows
  // instead, since the layout's student branch is the owner branch).
  // Everyone else keeps their real role. While the thesis is still loading,
  // the caller's true role applies — no interactive reviewer UI renders in
  // that window anyway (versions/annotations aren't loaded yet).
  const isOwnThesis = thesis != null && thesis.uploadedById === currentUid;
  const effectiveRole: ViewerRole =
    role === "faculty" && isOwnThesis ? "student" : role;

  // (canAnnotate is derived further down: it also depends on whether this
  // viewer has already left their one comment on the active version.)

  const versionsQuery = useThesisVersions(thesisService, canLoadVersions ? thesisId : "");
  const { versions, latestVersion } = versionsQuery;

  const activeVersion = versions.find((v) => v.id === selectedVersionId) ?? latestVersion;
  const activeVersionId = activeVersion?.id ?? null;

  // Resolve the signed download URL for whichever version is active.
  // activeVersion.filePath is the raw blob path and isn't directly fetchable by the browser.
  const fileQuery = useVersionFileUrl(thesisService, !versionsQuery.isError ? (activeVersionId ?? "") : "");
  const { fileUrl } = fileQuery;

  // Annotations are streamed live from Firestore for the active version.
  const {
    annotations: allAnnotations,
    isLoading: annotationsLoading,
    error: annotationsError,
  } = useAnnotationsLive(fileUrl && !fileQuery.isError ? annotationService : null, thesisId, activeVersionId ?? "");

  // ── Approval gate ─────────────────────────────────────────────────────
  // Faculty / program-head comments are created "pending": only an Admin or
  // a Program Head and the comment's own author see them until they're
  // approved. Everyone else (students included) sees approved comments only.
  // The server-side proceedings reader applies the same rule so pending
  // comments never reach the printed PDF.
  const canApprove =
    effectiveRole === "admin" || effectiveRole === "program_head";
  const annotations = allAnnotations.filter((annotation) => {
    if ((annotation.status ?? "approved") !== "pending") return true;
    if (canApprove) return true;
    return currentUid != null && annotation.reviewerId === currentUid;
  });
  const unresolvedCount = annotations.filter((a) => !a.isResolved).length;
  const resolvedCount = annotations.length - unresolvedCount;

  // ── One comment per reviewer per version ─────────────────────────────
  // Everyone but an Admin is capped at a single comment on the active
  // version: rather than adding a second one, they edit that comment in
  // place from the sidebar. Admins are exempt from the cap but may still
  // edit their own. Existing comments are grandfathered — they simply count
  // as "already commented", and the newest one keeps being editable.
  const ownAnnotations = currentUid
    ? allAnnotations.filter((a) => a.reviewerId === currentUid)
    : [];
  const isAdminViewer = effectiveRole === "admin";
  const capActive = !isAdminViewer && ownAnnotations.length > 0;
  // Role gate alone — used by the review panel's general-note composer.
  const isAnnotator = ANNOTATOR_ROLES.includes(effectiveRole);
  // Popup gate: annotator AND their one comment on this version is still
  // free (the popup would hit AnnotationLimitError otherwise).
  const canAddNotes = isAnnotator && !annotationsLoading && !annotationsError;
  const canAnnotate = canAddNotes && !capActive;

  // Newest first — the most recent own comment is the editable one, and only
  // while it's still pending. The approval roles (Admin / Program Head) are
  // the exception: their own comments are approved on creation, so their
  // newest comment stays editable after publication too — matching the
  // service's edit lock.
  const newestOwnFirst = [...ownAnnotations].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const editableAnnotation = canApprove
    ? (newestOwnFirst[0] ?? null)
    : (newestOwnFirst.find((a) => (a.status ?? "approved") === "pending") ??
      null);

  // ── Delete gate ───────────────────────────────────────────────────────
  // Students may only remove their own comments; anything authored by
  // faculty, a program head or an admin is theirs alone to delete. (Students
  // can't annotate at all today, so in practice a student never gets a
  // trash button.) Everyone else keeps the existing behaviour.
  const canDeleteAnnotation = useCallback(
    (annotation: AnnotationResponseDto) => {
      if (effectiveRole !== "student") return true;
      return (
        annotation.authorRole === "Student" &&
        currentUid != null &&
        annotation.reviewerId === currentUid
      );
    },
    [effectiveRole, currentUid]
  );

  const { mutate: createAnnotation, isPending: isCreating } =
    useCreateAnnotationLive(annotationService);
  const { mutate: updateAnnotation, isPending: isUpdatingComment } =
    useUpdateAnnotationLive(annotationService);
  const { mutate: approveAnnotation, isPending: isApproving } =
    useApproveAnnotationLive(annotationService);
  const { mutate: approveAllAnnotations, isPending: isApprovingAll } =
    useApproveAllAnnotationsLive(annotationService);
  const { mutate: resolveAnnotation, isPending: isResolving } =
    useResolveAnnotationLive(annotationService);
  const { mutate: deleteAnnotation, isPending: isDeletingComment } =
    useDeleteAnnotationLive(annotationService);
  const { mutate: generateProceedings, isPending: isGenerating } =
    useGenerateProceedings(thesisService);

  const handleAddAnnotation = useCallback(
    (dto: Omit<CreateAnnotationDto, "thesisVersionId">) => {
      if (!activeVersionId) return;
      createAnnotation(
        {
          thesisId,
          thesisVersionId: activeVersionId,
          // Stamped on the document: Admin / ProgramHead → approved on
          // creation, anyone else → pending.
          input: { ...dto, authorRole: VIEWER_ROLE_TO_PROFILE_ROLE[effectiveRole] },
        },
        {
          // The service rejects a second comment for the same reviewer — say
          // so instead of showing a generic failure (this also covers a stale
          // UI that still offered the selection popover).
          onError: (error) =>
            toast.error(
              error instanceof AnnotationLimitError
                ? error.message
                : getApiErrorMessage(error, "Couldn't add the comment.")
            ),
        }
      );
    },
    [thesisId, activeVersionId, createAnnotation, effectiveRole]
  );

  // In-place edit of the viewer's one comment: the text is replaced, the
  // highlight anchor stays put. Locked once the comment is approved.
  const handleUpdateAnnotation = useCallback(
    (annotationId: string, comment: string) => {
      if (!activeVersionId) return;
      updateAnnotation(
        {
          thesisId,
          thesisVersionId: activeVersionId,
          annotationId,
          dto: { comment },
        },
        {
          onSuccess: () => toast.success("Comment updated."),
          onError: (error) =>
            toast.error(
              error instanceof AnnotationEditLockedError ||
                error instanceof AnnotationLimitError
                ? error.message
                : getApiErrorMessage(error, "Couldn't update the comment.")
            ),
        }
      );
    },
    [thesisId, activeVersionId, updateAnnotation]
  );

  // General note from the review panel footer — no highlight anchor, so the
  // DTO carries an empty position and page 0: no overlay rect, no Page chip
  // (the sidebar hides it for anchorless comments) and nothing to jump to.
  // Everything else (pending/approved by role, one-comment cap, edit lock,
  // resolve/delete) flows through the exact same create path as a highlight.
  const handleAddNote = useCallback(
    (comment: string) => {
      handleAddAnnotation({ comment, positionJson: "{}", pageNumber: 0 });
    },
    [handleAddAnnotation]
  );

  const handleApprove = useCallback(
    (annotationId: string) => {
      if (!activeVersionId) return;
      approveAnnotation(
        { thesisId, thesisVersionId: activeVersionId, annotationId },
        {
          onSuccess: () => toast.success("Comment approved and published."),
          onError: (error) =>
            toast.error(
              getApiErrorMessage(error, "Couldn't approve the comment.")
            ),
        }
      );
    },
    [thesisId, activeVersionId, approveAnnotation]
  );

  // One click for the whole thesis version: every pending comment becomes
  // approved instead of the admin clicking each card's Approve button.
  const handleApproveAll = useCallback(() => {
    if (!activeVersionId) return;
    approveAllAnnotations(
      { thesisId, thesisVersionId: activeVersionId },
      {
        onSuccess: (approvedCount) =>
          toast.success(
            approvedCount === 1
              ? "1 comment approved and published."
              : `${approvedCount} comments approved and published.`
          ),
        onError: (error) =>
          toast.error(
            getApiErrorMessage(error, "Couldn't approve the comments.")
          ),
      }
    );
  }, [thesisId, activeVersionId, approveAllAnnotations]);

  const handleResolve = useCallback(
    (annotationId: string, dto: ResolveAnnotationDto) => {
      if (!activeVersionId) return;
      resolveAnnotation({
        thesisId,
        thesisVersionId: activeVersionId,
        annotationId,
        dto,
      });
    },
    [thesisId, activeVersionId, resolveAnnotation]
  );

  // Step 1: gate + stage. Nothing is deleted until the dialog is confirmed.
  const handleDelete = useCallback(
    (annotationId: string) => {
      if (!activeVersionId) return;
      // Defense in depth: the sidebar hides the trash button for comments a
      // student may not remove, but re-check here so a stale UI can't delete
      // a faculty / program-head / admin comment.
      const target = annotations.find((a) => a.id === annotationId);
      if (target && !canDeleteAnnotation(target)) {
        toast.error("You can only delete your own comments.");
        return;
      }
      setDeleteCommentId(annotationId);
    },
    [activeVersionId, annotations, canDeleteAnnotation]
  );

  // Step 2: the confirmed delete.
  const handleConfirmDeleteComment = useCallback(() => {
    if (!activeVersionId || !deleteCommentId) return;
    deleteAnnotation(
      { thesisId, thesisVersionId: activeVersionId, annotationId: deleteCommentId },
      {
        onSuccess: () => setDeleteCommentId(null),
        onError: (error) => {
          setDeleteCommentId(null);
          toast.error(getApiErrorMessage(error, "Couldn't delete the comment."));
        },
      }
    );
  }, [thesisId, activeVersionId, deleteCommentId, deleteAnnotation]);

  const commentToDelete = deleteCommentId
    ? annotations.find((a) => a.id === deleteCommentId)
    : undefined;

  const { mutate: deleteVersion, isPending: isDeletingVersion } =
    useDeleteThesisVersion(thesisService);

  // Owner-only delete: the signed-in student must be the leader of THIS
  // thesis's research group (thesis.groupId === the user's group) — leaders of
  // other groups and reviewers never see the button. Latest-only, and while a
  // defense is scheduled the initial version is locked; the server re-checks
  // all of these.
  const isVersionOwner =
    role === "student" &&
    isGroupLeader &&
    !!thesis?.groupId &&
    currentGroupId != null &&
    thesis.groupId === currentGroupId;
  const isLatestVersionActive =
    !!activeVersion && !!latestVersion && activeVersion.id === latestVersion.id;
  const isInitialVersion = activeVersion?.versionNumber === 1;
  const isScheduled = normalizeThesisStatus(thesis?.status) === "scheduled";
  const initialVersionLocked = isInitialVersion && isScheduled;
  const canDeleteVersion = isVersionOwner && isLatestVersionActive && !initialVersionLocked;
  const deleteVersionBlockedReason =
    isVersionOwner && isLatestVersionActive && initialVersionLocked
      ? "The initial version can't be deleted because the defense is scheduled."
      : undefined;

  const handleRequestDelete = useCallback(() => setDeleteDialogOpen(true), []);

  const handleDeleteVersion = useCallback(() => {
    if (!activeVersionId) return;
    const wasLastVersion = versions.length <= 1;
    setDeleteDialogOpen(false);

    deleteVersion(
      { thesisId, versionId: activeVersionId },
      {
        onSuccess: () => {
          // Reset so the selector falls back to whatever version is now latest
          // (null after the last-version cascade).
          setSelectedVersionId(null);
          toast.success(
            wasLastVersion ? "Thesis deleted." : "Version deleted."
          );
          if (wasLastVersion) onBack?.();
        },
        onError: (err) =>
          toast.error(getApiErrorMessage(err, "Couldn't delete the version.")),
      }
    );
  }, [activeVersionId, versions.length, deleteVersion, thesisId, onBack]);

  const handleGenerateProceedings = useCallback(() => {
    generateProceedings(thesisId, {
      onError: (error) => {
        const fallback = "Couldn't generate the proceedings.";
        void getProceedingsErrorMessage(error, fallback)
          .then((message) => toast.error(message))
          .catch(() => toast.error(fallback));
      },
    });
  }, [thesisId, generateProceedings]);

  // Only schedulers need the panelist pool. Fetching it for every viewer made
  // Faculty/Student/Guest sessions request the pool (and, on hosts without the
  // managed endpoint, the Admin-only list) for a form they cannot open.
  const { data: panelistPool } = usePanelistPool(
    facultyService,
    programHeadService,
    adminService,
    canLoadVersions && canSchedule && (effectiveRole === "admin" || effectiveRole === "program_head"),
    panelistScheduleService,
  );
  const { mutateAsync: createSchedule } = useCreateSchedule(scheduleService);
  const scheduledBy = user?.displayName ?? user?.email ?? "";
  // Same gate as the panelist pool: only schedulers (Admin / Program Head)
  // open the schedule modal, so only they ever fetch a date's day panel.
  const canLoadDayPanel =
    canSchedule && (effectiveRole === "admin" || effectiveRole === "program_head");
  const handleLoadDailyPanel = useCallback(
    (date: string) => scheduleService.getDailyPanel(date),
    [scheduleService],
  );

  const reads = [thesisQuery, versionsQuery, fileQuery];
  const failedRead = reads.find((query) => query.isError);
  // The API deliberately returns the same 404 for hidden and missing theses.
  // A null detail is therefore terminal, not another pending viewer query.
  const inaccessible = (thesisQuery.isSuccess && !thesis) || reads.some((query) => {
    const status = getApiErrorStatus(query.error);
    return status === 401 || status === 403 || status === 404;
  });

  if (inaccessible || failedRead) {
    return (
      <section className="flex min-h-full flex-col gap-4 bg-surface-container-low p-4 sm:p-6">
        {onBack && (
          <Button type="button" variant="ghost" onClick={onBack} className="flex w-fit items-center gap-2">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
          </Button>
        )}
        <div role="alert" className="m-auto w-full max-w-xl">
          <ErrorState
            title={inaccessible ? "Thesis unavailable" : "Could not load thesis"}
            message={inaccessible
              ? "You are not allowed to view this research group's thesis submission"
              : "The thesis couldn't be loaded. Check your connection and try again."}
            onRetry={inaccessible ? undefined : () => void failedRead?.refetch()}
          />
        </div>
      </section>
    );
  }

  return (
    <>
      <ThesisPDFViewerLayout
        thesis={thesis ?? null}
        role={effectiveRole}
        versions={versions}
        activeVersion={activeVersion ?? null}
        fileUrl={fileUrl}
        annotations={annotations}
        unresolvedCount={unresolvedCount}
        resolvedCount={resolvedCount}
        isLoading={thesisQuery.isLoading || versionsQuery.isLoading || fileQuery.isLoading}
        annotationsLoading={annotationsLoading}
        annotationsUnavailable={!!annotationsError}
        isGenerating={isGenerating}
        isCreating={isCreating}
        isResolving={isResolving}
        canAnnotate={canAnnotate}
        canApprove={canApprove}
        isApproving={isApproving || isApprovingAll}
        editableAnnotation={editableAnnotation}
        onUpdateAnnotation={handleUpdateAnnotation}
        isUpdatingAnnotation={isUpdatingComment}
        onApprove={handleApprove}
        onApproveAll={handleApproveAll}
        canDeleteAnnotation={canDeleteAnnotation}
        canDeleteVersion={canDeleteVersion}
        deleteVersionBlockedReason={deleteVersionBlockedReason}
        deleteDialogOpen={deleteDialogOpen}
        isDeletingVersion={isDeletingVersion}
        onRequestDelete={handleRequestDelete}
        onDeleteVersion={handleDeleteVersion}
        onCancelDelete={() => setDeleteDialogOpen(false)}
        onVersionChange={setSelectedVersionId}
        onAddAnnotation={handleAddAnnotation}
        canAddNote={canAddNotes}
        noteLimitReached={isAnnotator && capActive}
        onAddNote={handleAddNote}
        onResolve={handleResolve}
        onDelete={handleDelete}
        onGenerateProceedings={handleGenerateProceedings}
        onBack={onBack}
        onSubmitRevision={onSubmitRevision}
        panelistPool={panelistPool ?? []}
        scheduledBy={scheduledBy}
        onConfirmSchedule={(payload) => createSchedule(payload)}
        onLoadDailyPanel={canLoadDayPanel ? handleLoadDailyPanel : undefined}
        canSchedule={canSchedule}
      />

      {/* Deleting a comment has no undo — every role confirms first. */}
      <ConfirmDialog
        open={deleteCommentId !== null}
        title="Delete this comment?"
        description={
          commentToDelete
            ? `"${truncate(commentToDelete.comment, 140)}" will be removed from this version for everyone. This can't be undone.`
            : "This comment will be removed from this version for everyone. This can't be undone."
        }
        confirmLabel="Delete"
        loading={isDeletingComment}
        onConfirm={handleConfirmDeleteComment}
        onCancel={() => setDeleteCommentId(null)}
      />
    </>
  );
}
