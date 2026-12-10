using server.Models.DTOs.Schedule;

namespace server.Services.Interfaces
{
    /// <summary>
    /// The defense panel assigned to a whole DATE (the pending rail's
    /// "panel for this day" default), plus the push of that panel onto the
    /// defenses already booked on the date.
    /// </summary>
    public interface IDailyPanelService
    {
        /// <summary>The panel saved for a date; null when none exists.</summary>
        Task<DailyPanelResponseDto?> GetByDateAsync(DateOnly date);

        /// <summary>
        /// Saves the date's panel AND replaces the panelists on every defense
        /// already scheduled that day (per-defense edits stick until the day
        /// panel is saved again).
        /// </summary>
        Task<bool> UpsertAsync(UpsertDailyPanelDto dto);

        /// <summary>Removes the default only — booked defenses keep their panel.</summary>
        Task<bool> DeleteAsync(DateOnly date);
    }
}
