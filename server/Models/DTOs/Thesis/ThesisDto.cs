using System.ComponentModel.DataAnnotations;

namespace server.Models.DTOs.Thesis
{
    public class SubmitThesisDto
    {
        [Required]
        public IFormFile? File { get; set; } = null;
        [Required]
        [MaxLength(255)]
        
        public string Title { get; set; } = string.Empty;

        [Required]
        public string Abstract { get; set; } = string.Empty;
        public string? FilePath { get; set; }

        [Required]
        public string UploadedById { get; set; } = string.Empty;

        // Admin archival uploads only: one author per line (\n-separated).
        // Stored in Firestore beside the abstract — NEVER in the SQL Abstract
        // column — and forwarded to Pinecone as vector metadata.
        public string? Authors { get; set; }

        // Admin archival uploads only: 4-digit publication year, same
        // Firestore + Pinecone treatment as Authors.
        public string? PublicationYear { get; set; }

        // Author-name withholding (D2): the student may request it at submit
        // time, and an Admin may set it on an archival upload. Multipart form
        // checkbox — absent = false = names are publishable to the AI layer.
        public bool AuthorsWithheld { get; set; }
    }

    /// <summary>Admin toggle for an already-stored thesis (PUT /thesis/{id}/authors-visibility).</summary>
    public class UpdateAuthorsVisibilityDto
    {
        public bool AuthorsWithheld { get; set; }
    }

    public class UpdateThesisDto
    {
        [MaxLength(255)]
        public string? Title { get; set; }
        public string? Abstract { get; set; }
        public string? FilePath { get; set; }
    }

    public class UpdateThesisStatusDto
    {
        [Required]
        [MaxLength(15)]
        public string Status { get; set; } = string.Empty;
    }

    public class ThesisResponseDto
    {
        public Guid Id { get; set; }
        public string? Title { get; set; }
        /// <summary>
        /// Abstract TEXT for clients. The SQL column stores the Firestore
        /// document ID (legacy rows store raw text) — the service resolves
        /// this field from Firestore before returning (see IThesisAbstractService).
        /// </summary>
        public string? Abstract { get; set; }
        public string FilePath { get; set; } = string.Empty;
        public string UploadedById { get; set; } = string.Empty;
        public string? Status { get; set; }
        public string? PineconeStatus { get; set; }
        public DateTime? SubmittedAt { get; set; }
        public DateTime? ReviewedAt { get; set; }
        public DateTime? ApprovedAt { get; set; }
        public DateTime? RejectedAt { get; set; }
        public DateTime? IndexedAt { get; set; }
        public DateTime UpdatedAt { get; set; }
        public Guid? GroupId { get; set; }

        //The entity doesn't have this property, it's just populated from fetching the service. 
        public DateTime? ScheduledAt { get; set; }
        public string? ScheduledVenue { get; set; }

        // Institute of the research group's leader — populated from the
        // ResearchGroup.Leader navigation so clients can group/filter by
        // academic program (ICS / IBE / ITE). Null for legacy uploads
        // submitted without a research group.
        public string? Institute { get; set; }

        // Author names. Resolution order: the Firestore "authors" array
        // (admin archival uploads) overwrites the mapped value, which comes
        // from the research group's members (ResearchGroup.Students) with the
        // group leader listed first. Empty when neither source has authors.
        public List<string> Authors { get; set; } = [];

        // Publication year resolved from Firestore for admin archival uploads
        // (null for student submissions and legacy rows).
        public string? PublicationYear { get; set; }

        /// <summary>
        /// True = this thesis' authors are never sent to the AI/vector layer.
        /// The catalog still lists the names (Authors above); Admin UI shows a
        /// badge and a toggle.
        /// </summary>
        public bool AuthorsWithheld { get; set; }

        // Who submitted this: "Student" | "Faculty" | "Admin". Resolved at read
        // time from UploadedById against the role tables (no schema change) —
        // powers the registry's submitter badge and lets the UI distinguish
        // faculty submissions from admin archival uploads. Null on write
        // responses that skip resolution.
        public string? SubmitterRole { get; set; }

    }

    public sealed record ThesisCatalogFilter(string? Program, string? Status);

    public sealed class ThesisCatalogPageDto
    {
        public IReadOnlyList<ThesisResponseDto> Items { get; init; } = [];
        public bool HasMore { get; init; }
    }

    public sealed record ThesisIndexedYearDto(int Year, int Count);

    // ── Catalog counts (GET /thesis/counts) ──────────────────────────────────
    // ONE grouped query over the Theses table: no thesis rows travel to the
    // client, so the dashboard can show institution-wide totals instead of the
    // 10-row catalog page. Visibility matches the list/search endpoints — an
    // Admin sees every row, everyone else sees only what they may open.
    public class ThesisCountsDto
    {
        /// <summary>Every visible record, regardless of status.</summary>
        public int Total { get; set; }

        // Per-status tallies (statuses are normalized case-insensitively
        // server-side, so legacy casing never splits a bucket).
        public int Pending { get; set; }
        public int UnderReview { get; set; }
        public int Revision { get; set; }
        public int Approved { get; set; }
        public int Scheduled { get; set; }
        public int Indexed { get; set; }
        /// <summary>Indexed records with a known indexing date, grouped by year.</summary>
        public List<ThesisIndexedYearDto> IndexedByYear { get; set; } = [];
        public int Rejected { get; set; }

        /// <summary>Any stored status this endpoint does not recognize.</summary>
        public int Other { get; set; }

        /// <summary>
        /// Records still waiting on a staff decision:
        /// Pending + Under Review + Revision.
        /// </summary>
        public int AwaitingReview { get; set; }

        /// <summary>
        /// Approved + Scheduled: cleared for defense / defense booked, but not
        /// yet in the vector store.
        /// </summary>
        public int ApprovedOrScheduled { get; set; }
    }

    // ── Schedulable pending submissions (GET /thesis/schedulable) ────────────
    // One row per Pending thesis whose research group can still be scheduled
    // ("For Revision" rows are excluded). Powers the drag-and-drop side panel
    // on the admin/program-head schedule page: the group's identity (leader /
    // institute / authors) and the lifecycle status travel with the thesis so
    // the panel card can render without extra lookups.
    public class SchedulableThesisDto
    {
        public Guid ThesisId { get; set; }
        public Guid GroupId { get; set; }
        public string? Title { get; set; }
        /// <summary>Raw lifecycle status ("Pending" — the only value the rail returns today).</summary>
        public string? Status { get; set; }
        public string GroupName { get; set; } = string.Empty;
        public string ResearchTitle { get; set; } = string.Empty;
        public string? Institute { get; set; }
        public string LeaderId { get; set; } = string.Empty;
        public string LeaderName { get; set; } = string.Empty;
        /// <summary>Group leader's academic program (e.g. "BSIT") — panel filter.</summary>
        public string? LeaderProgram { get; set; }
        /// <summary>Group leader's section letter (e.g. "A") — panel filter.</summary>
        public string? LeaderSection { get; set; }
        public List<string> Authors { get; set; } = [];
        public DateTime? SubmittedAt { get; set; }
        /// <summary>Thesis uploader — the student leader the group links through.</summary>
        public string UploadedById { get; set; } = string.Empty;

        // ── Existing booking (For-Revision re-scheduling) ────────────────────
        // DORMANT: the rail only returns Pending rows, so these always come
        // back null today. Kept for a possible return of For-Revision
        // re-scheduling: a re-opened defense already owns a booking, and these
        // fields describe the booking a drop would replace. Null for groups
        // that have never been scheduled.
        public Guid? ExistingScheduleId { get; set; }
        public string? ExistingScheduleDate { get; set; }
        public string? ExistingScheduleStartTime { get; set; }
        public string? ExistingScheduleEndingTime { get; set; }
        public string? ExistingScheduleRoom { get; set; }
    }

    // ── Metadata-only ingestion (POST /thesis/ingest) ────────────────────────
    // Approve/reindex sends ONLY the thesis id. The server resolves title,
    // authors, year and abstract from SQL/Firestore/research-group data and
    // synchronously upserts ONE metadata vector per thesis — no full text, no
    // staging, no background body-chunk job.

    public class IngestThesisDto
    {
        public Guid ThesisId { get; set; }

        /// <summary>
        /// Optional author-visibility override applied BEFORE metadata
        /// resolution (D2: Admin sets it at approve). Null = keep the stored
        /// value. The admin panel also sends it so an approval and the
        /// consent decision land in one request.
        /// </summary>
        public bool? AuthorsWithheld { get; set; }
    }

    public class IngestThesisResponseDto
    {
        public Guid ThesisId { get; set; }

        /// <summary>
        /// "Indexed" = metadata vector upserted, thesis citable;
        /// "Failed".
        /// </summary>
        public string Status { get; set; } = string.Empty;

        /// <summary>Vectors upserted (the metadata vector: 0 or 1).</summary>
        public int VectorCount { get; set; }
    }
}
