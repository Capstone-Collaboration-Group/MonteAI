using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Runtime.Serialization;
using System.Text.Json.Serialization;

namespace server.Models.Entities
{
    [JsonConverter(typeof(JsonStringEnumConverter))]
    public enum PanelistType
    {
        [EnumMember(Value =("faculty"))]
        Faculty,
        [EnumMember(Value =("program-head"))]
        ProgramHead,
        [EnumMember(Value =("admin"))]
        Admin,
        // Internal panelist account (school email) created only to review
        // theses / sit on defense panels.
        [EnumMember(Value =("panelist"))]
        Panelist,
        // External reviewer from outside the school. Review-only access.
        [EnumMember(Value =("guest"))]
        Guest
    }
    public class PanelistSchedule
    {
        public Guid ScheduleId { get; set; }
        public Schedule? Schedule { get; set;}

        [MaxLength(128)]
        public string PanelistId { get; set; } = string.Empty;
        [Required]
        public PanelistType? PanelistType { get; set; }

        [MaxLength(50)]
        public string? Role { get; set;}
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    }
}
