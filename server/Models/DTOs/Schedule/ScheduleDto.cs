using System.ComponentModel.DataAnnotations;
using server.Models.DTOs.PanelistSchedule;
using server.Models.DTOs.ResearchGroup;

namespace server.Models.DTOs.Schedule
{
    public class CreateScheduleDto
    {
        [Required]
        public string ScheduledBy { get; set; } = string.Empty;

        public Guid? GroupId { get; set; }
            
        [Required]
        public DateOnly Date { get; set; }

        [Required]
        public TimeOnly StartTime { get; set; }

        [Required]
        public TimeOnly EndingTime { get; set; }

        [Required]
        public string RoomVenue { get; set; } = string.Empty;

        public string? AdditionalInformation { get; set; }

        /// <summary>
        /// The defense panel. May come in empty (or omitted): the service then
        /// falls back to the day panel saved for <see cref="Date"/>, and only
        /// rejects the create when neither exists — so an API drop without an
        /// explicit panel still honors "the panel for that day".
        /// </summary>
        public List<CreatePanelistEntryDto> Panelists { get; set; } = [];

        /// <summary>
        /// Re-book a group that already owns a defense (For-Revision workflow).
        /// Without it the create call 409s — one schedule per group. With it,
        /// the group's existing schedule(s) are removed in the same save, so a
        /// drop can move the defense without a separate delete.
        /// </summary>
        public bool ReplaceExisting { get; set; }
    }

    public class CreatePanelistEntryDto
    {
        [Required]
        public string PanelistId { get; set; } = string.Empty;
        [Required]
        public string PanelistType { get; set; } = string.Empty;

        /// <summary>
        /// Defense-panel role the scheduler assigns ("Panel Chairperson" /
        /// "Panel Member" / "Capstone Adviser"); the proceedings print it in
        /// Section II. Null on schedules created before roles were captured.
        /// </summary>
        [MaxLength(50)]
        public string? Role { get; set; }
    }
    public class UpdateScheduleDto
    {
        public Guid? GroupId { get; set; }

        public DateOnly? Date { get; set; }

        public TimeOnly? StartTime { get; set; }

        public TimeOnly? EndingTime { get; set; }

        public string? RoomVenue { get; set; }

        public string? AdditionalInformation { get; set; }

        public List<PanelistScheduleResponseDto>? Panelists { get; set; }
    }

    // Narrow, purpose-built DTO for drag/resize. Date & time are required
    // (non-nullable) so a missing/invalid field fails model binding loudly
    // instead of silently writing DateOnly.MinValue ("0001-01-01") to the DB.
    public class UpdateScheduleTimesDto
    {
        [Required]
        public DateOnly Date { get; set; }

        [Required]
        public TimeOnly StartTime { get; set; }

        [Required]
        public TimeOnly EndingTime { get; set; }
    }

    public class ScheduleResponseDto
    {
        public Guid ScheduleId { get; set; }

        public string ScheduledBy { get; set; } = string.Empty;

        public ResearchGroupResponseDto? ResearchGroup { get; set; }

        /// <summary>
        /// The thesis this defense belongs to, resolved by the service layer
        /// from the schedule's research group (legacy submissions fall back to
        /// the group leader's own upload). Mobile uses it to deep-link the
        /// defense sheet's title into the thesis viewer. Null when the group
        /// has not submitted a manuscript yet.
        /// </summary>
        public Guid? ThesisId { get; set; }

        public DateOnly Date { get; set; }

        public TimeOnly StartTime { get; set; }

        public TimeOnly EndingTime { get; set; }

        public string RoomVenue { get; set; } = string.Empty;

        public string? AdditionalInformation { get; set; }

        public List<PanelistScheduleResponseDto> Panelists { get; set;} = [];
    }
    // ResearchGroup is excluded in the response because its a navigation property 

}