using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace server.Models.Entities
{
    public class Thesis 
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public Guid Id { get; set; }

        [Required]
        [MaxLength(255)]
        public string? Title{ get; set; }

        public ICollection<Submission> Submissions { get; set; } = [];

        // Since the abstract will be stored in the Firestore, this column stores
        // the Firestore document ID that holds the per-version abstract texts
        // (collection: thesis_abstracts, one doc per thesis). Legacy rows still
        // hold the raw abstract text — readers treat non-GUID values as raw text.
        [Required]
        public string? Abstract { get; set; }

        public string FilePath { get; set; } = string.Empty;

        [Required]
        public string UploadedById { get; set; } = string.Empty;

        [Required]
        [MaxLength(15)]
        public string? Status { get; set; } = "Pending";

        public string? PineconeStatus { get; set; } = "None";

        /// <summary>
        /// Author-name withholding (per thesis, set by the student at submit
        /// time or by an Admin at approval/archival upload). When true the
        /// author names never reach an AI/vector surface: they are excluded
        /// from the embedding input, from the Pinecone metadata, from the
        /// planner/synthesizer prompts and from the deterministic templates.
        /// The catalog, the PDF and the admin panel still show them.
        /// Enforced in one place — ThesisMetadataResolver.
        /// </summary>
        public bool AuthorsWithheld { get; set; }

        public Guid? GroupId { get; set; }
        public ResearchGroup? ResearchGroup { get; set; }

        public DateTime? SubmittedAt { get; set; }
        public DateTime? ReviewedAt { get; set; }
        public DateTime? ApprovedAt { get; set; }
        public DateTime? RejectedAt { get; set; }
        public DateTime? IndexedAt { get; set; }
        /// <summary>
        /// When the thesis was last sent back "For Revision". There was no
        /// stamp for this stage, so deleting a schedule rebuilt the pre-schedule
        /// status from the other stamps and a Revision thesis came back as
        /// "Rejected" (RejectedAt was often its only stamp). Stamped by
        /// UpdateStatusAsync, read by ScheduleRepository's rollback.
        /// </summary>
        public DateTime? RevisionAt { get; set; }
        public DateTime UpdatedAt { get; set; }
    }
}
