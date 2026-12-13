// packages/ui/src/pages/ThesesManagementPage.tsx
//
// Role-aware thesis catalog. The same page backs the desktop console and the
// web app: Admin gets full lifecycle management, Program Head gets moderation
// (reject / request revision), and everyone else gets the read-only catalog.
//
// RBAC mirrors the server, which is still the source of truth:
//   • POST /thesis/ingest, DELETE /thesis/{id}, POST /thesis/submit → Admin
//   • PATCH /thesis/update/status → Admin,ProgramHead, but Approved/Indexed
//     are Admin-only (enforced inside ThesisController).
import { useState } from "react";
import { toast } from "sonner";
import type { ThesisService } from "@monteai/api";
import {
  useDeleteThesis,
  useIngestThesis,
  useSetAuthorsWithheld,
  useSubmitThesis,
  useUpdateThesis,
  useUpdateThesisStatus,
} from "@monteai/hooks";
import type {
  AuthUser,
  IngestThesisResponseDto,
  ThesisActionType,
  ThesisResponseDto,
} from "@monteai/types";
import { programFromInstitute } from "@monteai/types";
import { getApiErrorMessage } from "@monteai/utils";
import { ThesisCatalogPage } from "./ThesisCatalogPage";
import type { ThesisCatalogPreset } from "../components/Thesis/catalogFilters";
import { loadingToast } from "../components/Toaster";
import {
  ThesisDeleteDialog,
  ThesisEditModal,
  ThesisUploadModal,
  type CatalogNotice,
} from "../components/Thesis";

/** Reads `status` from either the bare DTO or the server's `{ result }` envelope. */
function ingestStatus(data: IngestThesisResponseDto | null | undefined): string | undefined {
  const payload = data as
    | (IngestThesisResponseDto & { result?: IngestThesisResponseDto })
    | null
    | undefined;
  return payload?.result?.status ?? payload?.status;
}

export interface ThesesManagementPageProps {
  thesisService: ThesisService;
  /** Signed-in profile (null while the profile query is still resolving). */
  profile: AuthUser | null;
  catalogPreset?: ThesisCatalogPreset;
  onViewDetails?: (thesisId: string) => void;
}

export function ThesesManagementPage({
  thesisService,
  profile,
  catalogPreset,
  onViewDetails,
}: ThesesManagementPageProps) {
  const { mutate: ingest } = useIngestThesis(thesisService);
  const { mutate: updateStatus } = useUpdateThesisStatus(thesisService);
  const { mutate: submitThesis, isPending: isUploading } = useSubmitThesis(thesisService);
  const { mutate: updateThesis, isPending: isUpdating } = useUpdateThesis(thesisService);
  const { mutate: deleteThesis, isPending: isDeleting } = useDeleteThesis(thesisService);
  const { mutate: setAuthorsWithheld } = useSetAuthorsWithheld(thesisService);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  // Full-CRUD modals — populated on demand from GET /thesis/{id} (the list
  // rows only carry summaries; the edit form needs the resolved abstract).
  const [editTarget, setEditTarget] = useState<ThesisResponseDto | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ThesisResponseDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<CatalogNotice | null>(null);

  // Catalogue operations that hit the server (approve / reindex / status /
  // author visibility) can take a few seconds — approve and reindex run a real
  // ingest (embed + Pinecone upsert). Without a pending state the admin sees a
  // frozen table and only learns the outcome from the green banner afterwards,
  // which sits above the list and may be scrolled out of view. So every such
  // action raises a persistent amber toast (top-right, always visible) AND
  // marks its row, which also blocks a duplicate click on the same request.
  const [pendingThesisId, setPendingThesisId] = useState<string | null>(null);

  const beginPending = (thesisId: string, message: string) => {
    setNotice(null);
    setPendingThesisId(thesisId);
    return loadingToast(message);
  };

  const endPending = (toastId: string | number) => {
    toast.dismiss(toastId);
    setPendingThesisId(null);
  };

  const isAdmin = profile?.role === "Admin";
  const isProgramHead = profile?.role === "ProgramHead";

  // Full CRUD (edit/delete), approval and reindex are Admin-only. Program Heads
  // can request revision or reject from the catalog. Faculty lost moderation
  // entirely; the server enforces the same split. Students/Faculty/Panelists
  // get an empty action list (read-only catalog).
  const allowedActions: ThesisActionType[] = isAdmin
    ? ["approve", "reject", "revision", "edit", "delete", "reindex", "authorsVisibility"]
    : isProgramHead
      ? ["reject", "revision"]
      : [];

  // Admin-only approve/reindex share POST /thesis/ingest, where the server
  // resolves the metadata and upserts the single metadata vector.
  const runIngest = (thesisId: string, action: "approve" | "reindex") => {
    const toastId = beginPending(
      thesisId,
      action === "reindex"
        ? "Reindexing — refreshing MonteAI's metadata index…"
        : "Approving — indexing this thesis for MonteAI…",
    );
    ingest(
      { thesisId },
      {
        onSuccess: (data) => {
          endPending(toastId);
          if (ingestStatus(data) === "Failed") {
            setNotice({
              variant: "error",
              message: "MonteAI could not ingest this thesis. Please try again.",
            });
            return;
          }
          setNotice({
            variant: "success",
            message:
              action === "reindex"
                ? "Reindexing complete — MonteAI refreshed this thesis's metadata index."
                : "Thesis approved and indexed — it is now searchable by MonteAI.",
          });
        },
        onError: (err) => {
          endPending(toastId);
          setNotice({
            variant: "error",
            message: getApiErrorMessage(
              err,
              "Failed to ingest thesis. Please try again.",
              "You are not allowed to index theses.",
            ),
          });
        },
      },
    );
  };

  const runStatusChange = (thesisId: string, action: "reject" | "revision") => {
    const toastId = beginPending(
      thesisId,
      action === "reject" ? "Rejecting this thesis…" : "Requesting a revision…",
    );
    updateStatus(
      { thesisId, status: action === "reject" ? "Rejected" : "Revision" },
      {
        onSuccess: (ok) => {
          endPending(toastId);
          if (ok === false) {
            setNotice({
              variant: "error",
              message: "The thesis status could not be updated. It may have changed already.",
            });
            return;
          }
          setNotice({
            variant: "success",
            message:
              action === "reject"
                ? "Thesis rejected — the research group can now see the decision."
                : "Revision requested — the group leader can upload a revised manuscript.",
          });
        },
        onError: (err) => {
          endPending(toastId);
          setNotice({
            variant: "error",
            message: getApiErrorMessage(
              err,
              "Failed to update the thesis status. Please try again.",
              "You are not allowed to moderate this thesis.",
            ),
          });
        },
      },
    );
  };

  const handleThesisAction = async (thesisId: string, action: ThesisActionType) => {
    // One catalogue operation at a time: the pending row's menu is replaced by a
    // spinner, but the grid view / a second row could still be clicked while a
    // request is in flight.
    if (pendingThesisId) return;

    if (action === "approve" || action === "reindex") {
      runIngest(thesisId, action);
      return;
    }
    if (action === "reject" || action === "revision") {
      runStatusChange(thesisId, action);
      return;
    }

    // Author-visibility toggle: read the current value first (the catalog rows
    // are summaries and the menu label is derived from it) then flip it. The
    // server rewrites the metadata vector on the same request.
    if (action === "authorsVisibility") {
      const toastId = beginPending(
        thesisId,
        "Updating author visibility — rewriting the metadata vector…",
      );
      try {
        const thesis = await thesisService.getThesis(thesisId);
        if (!thesis) throw new Error("not-found");
        const next = !thesis.authorsWithheld;

        setAuthorsWithheld(
          { thesisId, authorsWithheld: next },
          {
            onSuccess: (ok) => {
              endPending(toastId);
              if (!ok) {
                setNotice({
                  variant: "error",
                  message: "The author-visibility setting could not be changed. Please try again.",
                });
                return;
              }
              setNotice({
                variant: "success",
                message: next
                  ? "Author names are now withheld — MonteAI, its embeddings and its search index no longer contain them. The catalog and the PDF still show them."
                  : "Author names are now available to MonteAI again — the search index was refreshed.",
              });
            },
            onError: (err) => {
              endPending(toastId);
              setNotice({
                variant: "error",
                message: getApiErrorMessage(
                  err,
                  "Failed to change author visibility. Please try again.",
                  "You are not allowed to change author visibility.",
                ),
              });
            },
          },
        );
      } catch {
        endPending(toastId);
        setNotice({
          variant: "error",
          message: "Could not load the thesis details. Please try again.",
        });
      }
      return;
    }

    if (action === "edit" || action === "delete") {
      setNotice(null);
      try {
        const thesis = await thesisService.getThesis(thesisId);
        if (!thesis) throw new Error("not-found");
        if (action === "edit") {
          setEditError(null);
          setEditTarget(thesis);
        } else {
          setDeleteError(null);
          setDeleteTarget(thesis);
        }
      } catch {
        setNotice({
          variant: "error",
          message: "Could not load the thesis details. Please try again.",
        });
      }
    }
  };

  const canUpload = isAdmin;
  const institute = profile && "institute" in profile ? profile.institute : null;

  return (
    <>
      <ThesisCatalogPage
        key={catalogPreset?.navigationKey}
        thesisService={thesisService}
        allowedActions={allowedActions}
        canUpload={canUpload}
        initialProgram={programFromInstitute(institute)}
        preset={catalogPreset}
        showSubmitter={isAdmin || isProgramHead}
        onUploadThesis={() => {
          setUploadError(null);
          setUploadSuccess(null);
          setUploadOpen(true);
        }}
        onViewDetails={onViewDetails}
        onThesisAction={handleThesisAction}
        notice={notice}
        onDismissNotice={() => setNotice(null)}
        pendingThesisId={pendingThesisId}
      />

      <ThesisUploadModal
        isOpen={uploadOpen}
        onClose={() => {
          if (isUploading) return;
          setUploadOpen(false);
          setUploadError(null);
          setUploadSuccess(null);
        }}
        submitting={isUploading}
        error={uploadError}
        success={uploadSuccess}
        onSubmit={({ title, abstract, file, authors, publicationYear, authorsWithheld }) => {
          if (!profile) return;
          setUploadError(null);
          setUploadSuccess(null);
          submitThesis(
            {
              dto: {
                title,
                abstract,
                filePath: "",
                uploadedById: profile.id,
                authors,
                publicationYear,
                authorsWithheld,
              },
              file,
            },
            {
              onSuccess: () => {
                // Keep the modal open on the success confirmation view (Done closes it).
                setUploadError(null);
                setUploadSuccess(
                  "Thesis uploaded and indexed automatically — it is now searchable by MonteAI (status: Indexed).",
                );
              },
              onError: (err) =>
                setUploadError(
                  getApiErrorMessage(
                    err,
                    "Failed to upload thesis. Please try again.",
                    "You are not allowed to upload theses.",
                  ),
                ),
            },
          );
        }}
      />

      <ThesisEditModal
        isOpen={!!editTarget}
        thesis={editTarget}
        submitting={isUpdating}
        error={editError}
        onClose={() => {
          if (isUpdating) return;
          setEditTarget(null);
          setEditError(null);
        }}
        onSubmit={({ title, abstract }) => {
          if (!editTarget) return;
          setEditError(null);
          updateThesis(
            { id: editTarget.id, dto: { title, abstract } },
            {
              onSuccess: () => {
                setEditTarget(null);
                setNotice({
                  variant: "success",
                  message: "Thesis details updated — MonteAI's search index refreshed automatically.",
                });
              },
              onError: (err) =>
                setEditError(
                  getApiErrorMessage(
                    err,
                    "Failed to update thesis. Please try again.",
                    "You are not allowed to edit theses.",
                  ),
                ),
            },
          );
        }}
      />

      <ThesisDeleteDialog
        isOpen={!!deleteTarget}
        thesisTitle={deleteTarget?.title}
        submitting={isDeleting}
        error={deleteError}
        onClose={() => {
          if (isDeleting) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={() => {
          if (!deleteTarget) return;
          setDeleteError(null);
          deleteThesis(
            { id: deleteTarget.id },
            {
              onSuccess: (deleted) => {
                if (deleted === false) {
                  setDeleteError("The thesis could not be deleted — it may already be gone.");
                  return;
                }
                setDeleteTarget(null);
                setNotice({
                  variant: "success",
                  message: "Thesis deleted — record, document, and MonteAI index entries removed.",
                });
              },
              onError: (err) =>
                setDeleteError(
                  getApiErrorMessage(
                    err,
                    "Failed to delete thesis. Please try again.",
                    "You are not allowed to delete theses.",
                  ),
                ),
            },
          );
        }}
      />
    </>
  );
}
