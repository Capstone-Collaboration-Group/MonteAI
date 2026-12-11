using System.ComponentModel.DataAnnotations;
using server.Models.DTOs.PanelistSchedule;
using server.Models.Entities;

namespace server.Models.DTOs.Schedule
{
    /// <summary>
    /// Saves (or replaces) the defense panel for one DATE. The panel is the
    /// default every drop on that date uses, and saving it also pushes the
    /// panel onto the defenses already booked that day.
    /// </summary>
    public class UpsertDailyPanelDto
    {
        [Required]
        public DateOnly Date { get; set; }

        /// <summary>
        /// Same entry shape as a schedule's panel (id + type + role), so the
        /// rail's picker and this payload stay in sync.
        /// </summary>
        [Required]
        [MinLength(3, ErrorMessage = "At least 3 panelists are required for a day panel")]
        public List<CreatePanelistEntryDto> Panelists { get; set; } = [];

        /// <summary>Uid of the admin/program head saving the panel.</summary>
        public string AssignedBy { get; set; } = string.Empty;
    }

    /// <summary>The panel saved for a date, or null when none exists.</summary>
    public class DailyPanelResponseDto
    {
        public DateOnly Date { get; set; }

        public List<DailyPanelistResponseDto> Panelists { get; set; } = [];
    }

    public class DailyPanelistResponseDto
    {
        public string PanelistId { get; set; } = string.Empty;

        public PanelistType PanelistType { get; set; }

        public string? Role { get; set; }

        // Display name resolved from the Faculty/ProgramHead/Admin tables by
        // the service layer — PanelistId alone is unreadable in the rail.
        public string PanelistName { get; set; } = string.Empty;
    }
}
