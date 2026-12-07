using System.Security.Claims;

namespace server.Models.DTOs.Thesis
{
    /// <summary>
    /// The authenticated caller of a thesis catalog / viewer endpoint,
    /// distilled from the Firebase token's NameIdentifier + Role claims.
    ///
    /// Drives the shared visibility filter (ThesisRepository.ApplyVisibility):
    ///   • faculty-submitted theses (no research group, uploader in the
    ///     Faculties table) are visible to Admin + the submitting faculty only;
    ///   • Student / Faculty callers see only published (Indexed) theses plus
    ///     their own submission, so a pending submission stays trackable;
    ///   • Panelist / Guest reviewers see published (Indexed) theses only —
    ///     they hold no ownership and never upload;
    ///   • Admin / ProgramHead see every status.
    ///
    /// A null return means "no usable identity" — endpoints should 401.
    /// Internal server callers (analytics, ingestion runners) pass null to
    /// skip filtering entirely.
    /// </summary>
    public class ThesisCaller
    {
        public string Id { get; init; } = string.Empty;

        /// <summary>"Student" | "Faculty" | "Admin" | "ProgramHead" | "Panelist" | "Guest".</summary>
        public string Role { get; init; } = string.Empty;

        public bool IsAdmin => Role == "Admin";
        public bool IsStudent => Role == "Student";
        public bool IsFaculty => Role == "Faculty";
        /// <summary>Panelist / Guest reviewer accounts — read + comment only.</summary>
        public bool IsReviewer => Role is "Panelist" or "Guest";

        public static ThesisCaller? FromClaims(ClaimsPrincipal user)
        {
            var id = user.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrWhiteSpace(id)) return null;

            // One account maps to exactly one role table; the ordering only
            // matters if a token ever carries more than one role claim.
            var role =
                user.IsInRole("Admin") ? "Admin" :
                user.IsInRole("ProgramHead") ? "ProgramHead" :
                user.IsInRole("Faculty") ? "Faculty" :
                user.IsInRole("Student") ? "Student" :
                user.IsInRole("Panelist") ? "Panelist" :
                user.IsInRole("Guest") ? "Guest" :
                string.Empty;

            if (role.Length == 0) return null;

            return new ThesisCaller { Id = id, Role = role };
        }
    }
}
