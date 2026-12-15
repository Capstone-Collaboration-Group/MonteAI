export interface SubmitThesisDto {
  title: string;
  abstract: string;
  filePath?: string;
  uploadedById: string;
  /** Admin archival uploads: author names, one array entry per author. */
  authors?: string[];
  /** Admin archival uploads: 4-digit publication year. */
  publicationYear?: string;
  /**
   * Author-name withholding (consent): true = the names never reach
   * MonteAI/embeddings/Pinecone. Settable by the student at submit time and
   * by an Admin on archival upload. The catalog still shows the names.
   */
  authorsWithheld?: boolean;
}

export interface UpdateThesisDto {
  title?: string;
  abstract?: string;
  filePath?: string;
}

export interface UpdateThesisStatusDto {
  status: string;
}

export interface ThesisResponseDto {
  id: string;
  groupId: string;
  title?: string;
  abstract?: string;
  filePath?: string;
  uploadedById: string;
  status?: string;
  pineconeStatus?: string;
  submittedAt?: string;
  reviewedAt?: string;
  approvedAt?: string;
  rejectedAt?: string;
  indexedAt?: string;
  updatedAt: string;
  scheduledAt: string;
  scheduledVenue: string;
  authors: string[];
  /** Firestore-resolved publication year (admin archival uploads). */
  publicationYear?: string;
  /**
   * True = the authors asked not to be named to MonteAI. `authors` still
   * lists them (catalog/PDF), but no AI surface, embedding or vector does.
   */
  authorsWithheld?: boolean;
  institute?: string;
  /**
   * Who submitted this ("Student" | "Faculty" | "Admin") — resolved by the
   * server at read time from uploadedById against the role tables (no schema
   * change). Drives the registry's submitter badge; absent on some older
   * fixtures, so treat undefined as "Student".
   */
  submitterRole?: SubmitterRole;
}

/**
 * Pending submission whose research group can still be booked for a defense
 * (GET /thesis/schedulable) — "For Revision" rows are excluded. One row per
 * schedulable group — used by the drag-and-drop scheduling panel on the
 * admin / program-head schedule page.
 */
export interface SchedulableThesisDto {
  thesisId: string;
  groupId: string;
  title?: string;
  /** Raw lifecycle status — "Pending", "Revision" (displayed "For Revision"), … */
  status?: string;
  groupName: string;
  researchTitle: string;
  institute?: string;
  leaderId: string;
  leaderName: string;
  /** Group leader's program code (e.g. "BSIT") — pending-panel filter. */
  leaderProgram?: string;
  /** Group leader's section letter (e.g. "A") — pending-panel filter. */
  leaderSection?: string;
  authors: string[];
  submittedAt?: string;
  /** Thesis uploader — the student leader the group links through. */
  uploadedById: string;
  // ── Existing booking (For-Revision re-scheduling) ────────────────────────
  // DORMANT: the rail only returns unbooked Pending rows, so these are never
  // set today. Kept in case For-Revision re-scheduling returns — a re-opened
  // defense already owns a booking, and these describe what a drop replaces.
  existingScheduleId?: string;
  /** `yyyy-mm-dd` */
  existingScheduleDate?: string;
  /** `HH:mm` */
  existingScheduleStartTime?: string;
  /** `HH:mm` */
  existingScheduleEndingTime?: string;
  existingScheduleRoom?: string;
}



export interface ThesisCatalogCounts {
  active: number;
  archived: number;
}

/**
 * Aggregate counts from GET /thesis/counts — computed with ONE grouped SQL
 * query, so totals cover the whole catalog instead of the 10-row list page.
 * Visibility matches the list endpoints: an Admin sees institution-wide
 * numbers, everyone else only the rows they may open.
 */
export interface ThesisCountsDto {
  total: number;
  pending: number;
  underReview: number;
  revision: number;
  approved: number;
  scheduled: number;
  indexed: number;
  /** Indexed records with a known indexing date, grouped by year. */
  indexedByYear: { year: number; count: number }[];
  rejected: number;
  /** Any stored status the API does not recognize. */
  other: number;
  /** Pending + under review + revision — still needs a staff decision. */
  awaitingReview: number;
  /** Approved + scheduled — cleared/booked, not yet indexed. */
  approvedOrScheduled: number;
}



export type ThesisStatus = "pending" | "approved" | "scheduled" | "rejected" | "revision" | "indexed";

/**
 * Who submitted a manuscript, resolved server-side at read time. Admin
 * archival uploads are labeled "Admin" so they're distinguishable from
 * faculty submissions (both have no research group).
 */
export type SubmitterRole = "Student" | "Faculty" | "Admin";

/**
 * Catalog row actions. Moderation actions (approve/reject/revision/schedule)
 * are reviewer powers; "edit"/"delete" are full-CRUD management actions that
 * desktop only passes for Admin sessions (web/mobile stay read-only).
 * "reindex" re-runs metadata-only ingestion for an already-indexed thesis
 * (admin-only, desktop) — e.g. after an edit changed the abstract or authors.
 */
export type ThesisActionType =
  | "approve"
  | "reject"
  | "revision"
  | "schedule"
  | "edit"
  | "delete"
  | "reindex"
  /** Admin: toggle whether the authors' names may be sent to MonteAI. */
  | "authorsVisibility";

// ── Academic programs ────────────────────────────────────────────────────────
// Codes sent to the API as ?program=; labels are the canonical display names
// (mirrors packages/ui INSTITUTES). Keyword matching mirrors the server's
// ThesisRepository so mock and live filtering behave identically — stored
// institute values are full names that vary slightly across sources, so both
// sides match on keywords rather than equality. Bare "education" is never an
// ITE keyword: it would collide with "Institute of Business Education".
export type ThesisProgram = "ICS" | "IBE" | "ITE";

export interface ThesisCatalogFilter {
  program?: ThesisProgram;
  status?: ThesisStatus;
}

export interface ThesisCatalogPageDto {
  items: ThesisResponseDto[];
  hasMore: boolean;
}

export const THESIS_PROGRAMS: ReadonlyArray<{ code: ThesisProgram; label: string }> = [
  { code: "ICS", label: "Institute of Computing Studies" },
  { code: "IBE", label: "Institute of Business and Entrepreneurship" },
  { code: "ITE", label: "Institute of Teacher Education" },
];

const PROGRAM_KEYWORDS: Record<ThesisProgram, string[]> = {
  ICS: ["computing", "computer", "ics"],
  IBE: ["business", "entrepreneurship", "ibe"],
  ITE: ["teaching", "teacher", "technology", "ite"],
};

/** Case-insensitive keyword match of a stored institute against a program. */
export function instituteMatchesProgram(
  institute: string | null | undefined,
  program: ThesisProgram
): boolean {
  const value = (institute ?? "").toLowerCase();
  return PROGRAM_KEYWORDS[program].some((keyword) => value.includes(keyword));
}

/**
 * The catalog filter default for a profile's institute: the matching program
 * code (ICS / IBE / ITE), or null when the institute is missing/unmatched
 * (Admins have no institute → they default to "All institutes").
 */
export function programFromInstitute(
  institute: string | null | undefined
): ThesisProgram | null {
  if (!institute) return null;
  return (
    THESIS_PROGRAMS.find((p) => instituteMatchesProgram(institute, p.code))?.code ??
    null
  );
}

export interface ThesisSummary {
  id: string;
  groupId: string;
  title: string;
  authors: string[];
  status: ThesisStatus
  submittedDate: string;
  submittedAt?: string | null;
  updatedAt?: string | null;
  publicationYear?: string | null;
  excerpt?: string;
  institute: string;
  /** True = the authors' names are hidden from MonteAI (catalog still shows them). */
  authorsWithheld?: boolean;
  /** Undefined → treat as "Student" (pre-badged fixtures). */
  submitterRole?: SubmitterRole;
}


export function normalizeThesisStatus(value: string | null | undefined): string {
  const status = (value ?? "Pending").trim().toLowerCase();
  if (status === "published") return "indexed";
  if (status === "for revision") return "revision";
  if (status === "underreview") return "under review";
  return status;
}

export function toThesisSummary(dto: ThesisResponseDto): ThesisSummary {
  return {
    id: dto.id,
    groupId: dto.groupId,
    title: dto.title ?? "Untitled",
    authors: dto.authors ?? [],
    institute: dto.institute ?? "-",
    status: normalizeThesisStatus(dto.status) as ThesisStatus,
    submittedDate: dto.submittedAt ?? dto.updatedAt,
    submittedAt: dto.submittedAt,
    updatedAt: dto.updatedAt,
    publicationYear: dto.publicationYear,
    excerpt: dto.abstract,
    submitterRole: dto.submitterRole,
    authorsWithheld: dto.authorsWithheld ?? false,
  };
}

/**
 * Metadata-only ingestion payload (POST /thesis/ingest). The server resolves
 * authors/year/abstract itself (Firestore → research group → SubmittedAt)
 * and synchronously upserts ONE vector per thesis (thesis_{id}_meta) — no
 * PDF text, no chunks.
 */
export interface IngestThesisDto {
  thesisId: string;
  /**
   * Admin approval-time decision. Omit to keep whatever the student chose at
   * submit time; the server applies it before resolving metadata.
   */
  authorsWithheld?: boolean;
}

export interface IngestThesisResponseDto  {
  thesisId: string;
  /** Always 1 on success — one metadata vector per thesis. */
  vectorCount: number;
  status: 'Indexed' | 'Failed';
}

export interface ThesisVersion {
  id: string;
  thesisId: string;
  versionNumber: number;
  filePath?: string;
  uploadedById: string;
  uploadedAt: string;
  changeNote?: string;
}

/**
 * Publication state of a comment on a thesis. Comments from roles without
 * approval power (faculty, adviser) are created "pending" and only become
 * visible to everyone (and printable in the proceedings) once an Admin or
 * Program Head approves them. Comments authored by an approval role
 * (Admin, ProgramHead) are approved immediately; documents written before
 * this field existed have no status and are treated as "approved".
 */
export type AnnotationStatus = "pending" | "approved";

export interface AnnotationResponseDto {
  id: string;
  thesisId: string;
  thesisVersionId: string;
  reviewerId: string;
  comment: string;
  highlightedText?: string;
  positionJson: string;
  pageNumber: number;
  isResolved: boolean;
  resolvedAt: string;
  createdAt: string;
  resolverNote?: string;
  /** Profile role of the author ("Student" | "Faculty" | "ProgramHead" | "Admin"). */
  authorRole?: string;
  /** Missing = legacy document → treated as approved. */
  status?: AnnotationStatus;
  /** Admin uid that approved the comment. */
  approvedBy?: string;
  approvedAt?: string;
  /** Stamped whenever the author edits the comment in place. */
  editedAt?: string;
}

export interface CreateAnnotationDto {
  thesisVersionId: string;
  comment: string;
  highlightedText?: string;
  positionJson: string;
  pageNumber: number;
  /** Author's profile role — drives the pending/approved status on create. */
  authorRole?: string;
}

/**
 * In-place edit of the author's ONE comment on a thesis version. Only the
 * comment text is replaced — the highlight/page anchor stays put. Editors are
 * locked out once the comment is approved (see AnnotationService.updateAnnotation).
 */
export interface UpdateAnnotationDto {
  comment: string;
}

export interface ResolveAnnotationDto {
  isResolved: boolean;
  resolverNote?: string;
}

// Who is looking at the PDF viewer. Adviser/faculty/program-head/admin may
// create annotations; students only view them.
export type ViewerRole = "adviser" | "faculty" | "program_head" | "admin" | "student";

/**
 * Maps the API profile role (UserProfileDto.role: "Student" | "Faculty" |
 * "Admin" | "ProgramHead" | "Panelist" | "Guest") onto the viewer
 * vocabulary. Internal panelists and guest reviewers use the faculty
 * reviewer UI (comments/reviewer mode) but hold no faculty administration
 * powers. Anything unrecognized falls back to "student" — the
 * least-privileged role (view-only, no moderation actions).
 */
export function toViewerRole(role: string | null | undefined): ViewerRole {
  switch (role) {
    case "Admin":
      return "admin";
    case "ProgramHead":
      return "program_head";
    case "Faculty":
    case "Panelist":
    case "Guest":
      return "faculty";
    case "Student":
    default:
      return "student";
  }
}
