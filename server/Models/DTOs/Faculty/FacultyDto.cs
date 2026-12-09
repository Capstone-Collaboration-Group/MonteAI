using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace server.Models.DTOs.Faculty
{
    public class CreateFacultyDto
    {
        [Required]
        public string Id { get; set; } = string.Empty;

        [Required]
        [EmailAddress]
        [RegularExpression(@"^[a-zA-Z0-9._%+-]+@(student\.)?pnm\.edu\.ph$", ErrorMessage = "Email must be a valid @pnm.edu.ph or @student.pnm.edu.ph address.")]
        [MaxLength(100)]
        public string Email { get; set; } = string.Empty;

        [Required]
        [MaxLength(50)]
        public string FirstName { get; set; } = string.Empty;

        public char? MiddleInitial { get; set; }

        [Required]
        [MaxLength(50)]
        public string LastName { get; set; } = string.Empty;

        [MaxLength(10)]
        public string? Suffix { get; set; }

        [Required]
        [MaxLength(20)]
        public string Role { get; set; } = "Faculty";

        [Required]
        [MaxLength(100)]
        public string Institute { get; set; } = string.Empty;
    }

    // Profile edits must not change credentials, authentication role or status.
    [JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
    public class UpdateFacultyDto
    {
        [MaxLength(50)]
        public string? FirstName { get; set; }

        // Omit optional fields to leave them unchanged; send "" to clear them.
        [RegularExpression("^[A-Za-z]$", ErrorMessage = "Middle initial must be a single letter.")]
        public string? MiddleInitial { get; set; }

        [MaxLength(50)]
        public string? LastName { get; set; }

        [MaxLength(10)]
        public string? Suffix { get; set; }

        [MaxLength(100)]
        public string? Institute { get; set; }
    }

    public class FacultyResponseDto
    {
        public string Id { get; set; } = string.Empty;

        public string Email { get; set; } = string.Empty;

        public string FirstName { get; set; } = string.Empty;

        public char? MiddleInitial { get; set; }

        public string LastName { get; set; } = string.Empty;

        public string? Suffix { get; set; }

        public string Role { get; set; } = string.Empty;

        public bool? IsActive { get; set; }

        public string Institute { get; set; } = string.Empty;

        public DateTime CreatedAt { get; set; }

        public DateTime UpdatedAt { get; set; }
    }
}
