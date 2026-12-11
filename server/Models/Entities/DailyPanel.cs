using System.ComponentModel.DataAnnotations;

namespace server.Models.Entities
{
    /// <summary>
    /// A defense panel assigned to a whole DAY rather than to one thesis.
    /// The scheduler saves it once per date in the pending rail; every drop
    /// onto that date defaults to this panel, and saving it also pushes the
    /// panel onto the defenses already booked that day. The panelist still
    /// keeps whatever per-defense override the edit modal applies afterwards.
    /// Keyed (Date, PanelistId) — one role per person per day, mirroring
    /// PanelistSchedule's composite key.
    /// </summary>
    public class DailyPanel
    {
        public DateOnly Date { get; set; }

        [MaxLength(128)]
        public string PanelistId { get; set; } = string.Empty;

        public PanelistType PanelistType { get; set; }

        /// <summary>Panel Chairperson / Panel Member / Capstone Adviser.</summary>
        [MaxLength(50)]
        public string? Role { get; set; }

        /// <summary>Uid of the admin/program head who saved the day panel.</summary>
        public string AssignedBy { get; set; } = string.Empty;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}
