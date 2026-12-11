using server.Models.Entities;

namespace server.Repositories.Interfaces
{
    public interface IScheduleRepository
    {
        Task<IEnumerable<Schedule>> GetAllSchedulesAsync();

        Task<Schedule?> GetScheduleByIdAsync(Guid id);

        Task<Schedule?> GetScheduleByGroupIdAsync(Guid groupId);

        /// <summary>Every defense booked on a date, panelists included — the
        /// day-panel push's target list.</summary>
        Task<IReadOnlyList<Schedule>> GetSchedulesByDateAsync(DateOnly date);


        Task<bool> CreateScheduleAsync(Schedule schedule, bool replaceExisting = false);

        Task<bool> UpdateScheduleAsync(Schedule schedule);

        /// <summary>
        /// Swaps a schedule's panel WITHOUT the room/panelist conflict checks:
        /// the caller is a day-panel push, which never touches times or rooms,
        /// and the whole point is one panel shared across that day's defenses
        /// (which may sit in different rooms).
        /// </summary>
        Task<bool> ReplacePanelistsAsync(Schedule schedule, IReadOnlyList<PanelistSchedule> panelists);

        Task<bool> DeleteScheduleAsync(Guid id);


    }
}
