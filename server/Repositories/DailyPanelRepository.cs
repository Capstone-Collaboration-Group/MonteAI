using Microsoft.EntityFrameworkCore;
using server.Data;
using server.Models.Entities;
using server.Repositories.Interfaces;

namespace server.Repositories
{
    public class DailyPanelRepository : IDailyPanelRepository
    {
        private readonly AppDbContext _db;

        public DailyPanelRepository(AppDbContext db)
        {
            _db = db;
        }

        public async Task<IReadOnlyList<DailyPanel>> GetByDateAsync(DateOnly date)
            => await _db.DailyPanels
                .Where(p => p.Date == date)
                .OrderBy(p => p.CreatedAt)
                .ThenBy(p => p.PanelistId)
                .ToListAsync();

        public async Task<bool> ReplaceAsync(DateOnly date, IEnumerable<DailyPanel> panelists)
        {
            var existing = await _db.DailyPanels
                .Where(p => p.Date == date)
                .ToListAsync();

            _db.DailyPanels.RemoveRange(existing);
            await _db.SaveChangesAsync();

            foreach (var panelist in panelists)
            {
                panelist.Date = date;
                await _db.DailyPanels.AddAsync(panelist);
            }

            await _db.SaveChangesAsync();
            return true;
        }

        public async Task<bool> DeleteAsync(DateOnly date)
        {
            var existing = await _db.DailyPanels
                .Where(p => p.Date == date)
                .ToListAsync();

            if (existing.Count == 0) return false;

            _db.DailyPanels.RemoveRange(existing);
            await _db.SaveChangesAsync();
            return true;
        }
    }
}
