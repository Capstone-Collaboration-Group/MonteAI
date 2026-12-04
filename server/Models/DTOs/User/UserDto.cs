using System.ComponentModel.DataAnnotations;

namespace server.Models.DTOs.User
{
    public class RegisterUserDto
    {
        // ── Shared (User base) ────────────────────────────
        [Required]
        public string Id { get; set; } = null!;

        [Required]
        [EmailAddress]
        [MaxLength(100)]
        public string Email { get; set; } = null!;

        [Required]
        [MaxLength(50)]
        public string FirstName { get; set; } = null!;

        public char? MiddleInitial { get; set; }

        [Required]
        [MaxLength(50)]
        public string LastName { get; set; } = null!;

        [MaxLength(10)]
        public string? Suffix { get; set; }

        [Required]
        [MaxLength(20)]
        public string Role { get; set; } = null!; // "Student" | "Faculty" | "Admin" | "ProgramHead"

        public bool PrivacyNoticeAccepted { get; set; }

        [MaxLength(32)]
        public string? PrivacyNoticeVersion { get; set; }

        public bool TermsAccepted { get; set; }

        [MaxLength(32)]
        public string? TermsVersion { get; set; }

        // Student registration only. This signed receipt is validated and
        // consumed transactionally; its contents are never persisted.
        [MaxLength(4096)]
        public string? IdVerificationReceipt { get; set; }

        // ── Student-specific ──────────────────────────────
        public string? StudentNumber { get; set; }
        public Guid? GroupId { get; set; }
        public string? Position { get; set; }  // Student: "Leader" | "Member"

        [MaxLength(100)]
        public string? Institute { get; set; }

        [MaxLength(100)]
        public string? Program { get; set; }
        public int? YearLevel { get; set; }
        public string? Section { get; set; }

        // ── Faculty-specific ──────────────────────────────
        // Institute is shared with Student and ProgramHead above

        // ── ProgramHead-specific ──────────────────────────
        [MaxLength(100)]
        public string? ProgramHandled { get; set; }

        // ── Admin-specific ────────────────────────────────
        // Position is shared with Student above
    }



    // ── Staff-provisioned account creation (Admin / ProgramHead) ───────
    // Used by POST /auth/accounts. The password is handed to Firebase Admin
    // and is never stored in the application database.
    public class CreateManagedAccountDto
    {
        [Required]
        [MaxLength(50)]
        public string FirstName { get; set; } = null!;

        public char? MiddleInitial { get; set; }

        [Required]
        [MaxLength(50)]
        public string LastName { get; set; } = null!;

        [MaxLength(10)]
        public string? Suffix { get; set; }

        [Required]
        [EmailAddress]
        [MaxLength(100)]
        public string Email { get; set; } = null!;

        [Required]
        [MinLength(8, ErrorMessage = "Password must be at least 8 characters.")]
        [MaxLength(128)]
        public string Password { get; set; } = null!;

        // "Faculty" | "Panelist" | "Guest"
        [Required]
        [MaxLength(20)]
        public string Role { get; set; } = null!;

        // ICS | IBE | ITE. Required for Faculty/Panelist, omitted for Guest.
        [MaxLength(100)]
        public string? Institute { get; set; }

        public bool PrivacyNoticeAccepted { get; set; }

        [MaxLength(32)]
        public string? PrivacyNoticeVersion { get; set; }

        public bool TermsAccepted { get; set; }

        [MaxLength(32)]
        public string? TermsVersion { get; set; }
    }

    public class UpdateUserDto
    {
        [EmailAddress]
        [MaxLength(100)]
        public string? Email { get; set; }

        [MaxLength(50)]
        public string? FirstName { get; set; }

        public char? MiddleInitial { get; set; }

        [MaxLength(50)]
        public string? LastName { get; set; }

        [MaxLength(10)]
        public string? Suffix { get; set; }

        [MaxLength(20)]
        public string? Role { get; set; }

        public bool? IsActive { get; set; }

        // ── Profile fields (role-specific; null = leave unchanged) ──
        [MaxLength(50)]
        public string? StudentNumber { get; set; }

        [MaxLength(100)]
        public string? Institute { get; set; }

        [MaxLength(100)]
        public string? Program { get; set; }

        public int? YearLevel { get; set; }

        [MaxLength(50)]
        public string? Position { get; set; }

        [MaxLength(100)]
        public string? ProgramHandled { get; set; }
    }

    // ── Student-number login (mobile) ──────────────────────────────────
    // Mobile logs students in with their student number; this resolves the
    // number to the Firebase email so the client can run the standard
    // email/password sign-in flow.
    public class ResolveLoginRequestDto
    {
        [Required]
        [MaxLength(50)]
        public string StudentNumber { get; set; } = null!;
    }

    // ── Server-managed password change ─────────────────────────────────
    // POST /auth/change-password verifies the current password against
    // Firebase, writes the new one via the Admin SDK, then queues the
    // "password changed" security email.
    public class ChangePasswordRequestDto
    {
        [Required]
        public string CurrentPassword { get; set; } = null!;

        // Firebase enforces a 6-character minimum.
        [Required]
        [MinLength(6, ErrorMessage = "New password must be at least 6 characters.")]
        public string NewPassword { get; set; } = null!;
    }

    public class ResolveLoginResponseDto
    {
        public string StudentNumber { get; set; } = null!;
        public string Email { get; set; } = null!;
    }
    public class UserResponseDto
    {
        public string Id { get; set; } = null!;
        public string Email { get; set; } = null!;
        public string FirstName { get; set; } = null!;
        public char? MiddleInitial { get; set; }
        public string LastName { get; set; } = null!;
        public string? Suffix { get; set; }
        public string Role { get; set; } = null!;
        public bool? IsActive { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }

        // ── Role-specific profile fields (null when not applicable) ──
        public string? StudentNumber { get; set; }
        public string? Institute { get; set; }
        public string? Program { get; set; }
        public int? YearLevel { get; set; }
        public string? Position { get; set; }
        public string? ProgramHandled { get; set; }

        // TOTP MFA state (safe to expose — never the secret or codes).
        public bool TotpEnabled { get; set; }
    }
}
