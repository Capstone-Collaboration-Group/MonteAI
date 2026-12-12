using server.Models.Entities;

namespace server.Repositories.Interfaces
{
    public interface IDailyPanelRepository
    {
        /// <summary>The panel saved for a date (empty when none exists).</summary>
        Task<IReadOnlyList<DailyPanel>> GetByDateAsync(DateOnly date);

        /// <summary>Replaces the date's whole panel in one save.</summary>
        Task<bool> ReplaceAsync(DateOnly date, IEnumerable<DailyPanel> panelists);

        /// <summary>Drops the date's default panel (defenses untouched).</summary>
        Task<bool> DeleteAsync(DateOnly date);
    }
}
