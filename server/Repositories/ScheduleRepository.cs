using Microsoft.EntityFrameworkCore;
using server.Data;
using server.Models.Entities;
using server.Models.Exceptions;
using server.Repositories.Interfaces;

namespace server.Repositories
{
    public class ScheduleRepository : IScheduleRepository
    {
        private readonly AppDbContext _db;

        public ScheduleRepository(AppDbContext db)
        {
            _db = db;
        }
        //Might want to include Panelists in this query soon
        public async Task<IEnumerable<Schedule>> GetAllSchedulesAsync() 
            => await _db.Schedules
                .Include(s => s.Panelists)
                .Include(s => s.ResearchGroup)
                    .ThenInclude(rg => rg.Leader)
                .ToListAsync();

        public async Task<Schedule?> GetScheduleByIdAsync(Guid id)
            => await _db.Schedules
                .Include(s => s.Panelists)
                .Include(s => s.ResearchGroup)
                    .ThenInclude(rg => rg!.Leader)
                .FirstOrDefaultAsync(s => s.ScheduleId == id);

        public async Task<Schedule?> GetScheduleByGroupIdAsync(Guid groupId)
            => await _db.Schedules
                .Where(s => s.GroupId == groupId)
                .FirstOrDefaultAsync();

        public async Task<IReadOnlyList<Schedule>> GetSchedulesByDateAsync(DateOnly date)
            => await _db.Schedules
                .Include(s => s.Panelists)
                .Include(s => s.ResearchGroup)
                .Where(s => s.Date == date)
                .ToListAsync();

        public async Task<bool> ReplacePanelistsAsync(Schedule schedule, IReadOnlyList<PanelistSchedule> panelists)
        {
            // No conflict checks here on purpose — see the interface docs.
            // The push only rewrites the panel; date/time/room stay as-is.
            //
            // Two saves: the panel often overlaps (same chair kept), and
            // deleting + re-inserting the same (ScheduleId, PanelistId) key in
            // one SaveChanges risks an ordering failure on the composite PK.
            var current = schedule.Panelists.ToList();

            _db.PanelistSchedules.RemoveRange(current);
            schedule.Panelists.Clear();
            await _db.SaveChangesAsync();

            foreach (var panelist in panelists)
                schedule.Panelists.Add(panelist);

            await _db.SaveChangesAsync();
            return true;
        }

        // A panelist may never be booked into an overlapping time slot, and on a
        // given day must stay in a single room (no room-hopping between defenses).
        // Same-room, non-overlapping defenses on the same day remain allowed.
        // excludeScheduleIds lets a reschedule ignore the booking it replaces.
        private async Task<bool> HasPanelistConflictAsync(
            Schedule schedule,
            IReadOnlyCollection<Guid>? excludeScheduleIds = null)
        {
            var panelistIds = schedule.Panelists
                .Select(p => p.PanelistId)
                .Distinct()
                .ToList();
            if (panelistIds.Count == 0) return false;

            var excluded = excludeScheduleIds is { Count: > 0 }
                ? excludeScheduleIds.ToArray()
                : null;

            return await _db.PanelistSchedules
                .Include(ps => ps.Schedule)
                .AnyAsync(ps =>
                    panelistIds.Contains(ps.PanelistId) &&
                    (excluded == null || !excluded.Contains(ps.ScheduleId)) &&
                    ps.Schedule!.Date == schedule.Date &&
                    (ps.Schedule.RoomVenue != schedule.RoomVenue ||
                     (ps.Schedule.StartTime < schedule.EndingTime &&
                      ps.Schedule.EndingTime > schedule.StartTime)));
        }

        public async Task<bool> CreateScheduleAsync(Schedule schedule, bool replaceExisting = false)
        {
            // One defense per group. A For-Revision group keeps its existing
            // booking until the scheduler drops it again — that drop passes
            // replaceExisting, and the old row is removed in this same save so
            // the group is never left with two schedules.
            var replaced = new List<Schedule>();
            if (schedule.GroupId is Guid groupId)
            {
                replaced = await _db.Schedules
                    .Where(s => s.GroupId == groupId)
                    .ToListAsync();

                if (replaced.Count > 0 && !replaceExisting)
                    throw new ScheduleAlreadyExistsException(groupId);
            }

            var replacedIds = replaced.Select(s => s.ScheduleId).ToArray();
            if (replacedIds.Length > 0)
                _db.Schedules.RemoveRange(replaced);

            // Conflict queries still see the not-yet-saved deleted rows, so the
            // replaced booking must be excluded explicitly.
            var roomQuery = _db.Schedules.AsQueryable();
            if (replacedIds.Length > 0)
                roomQuery = roomQuery.Where(s => !replacedIds.Contains(s.ScheduleId));

            var hasConflict = await roomQuery
                .AnyAsync(s => s.Date == schedule.Date &&
                       s.RoomVenue == schedule.RoomVenue &&
                       s.StartTime < schedule.EndingTime &&
                       s.EndingTime > schedule.StartTime);
            if (hasConflict) return false;

            if (await HasPanelistConflictAsync(schedule, replacedIds)) return false;

            if (schedule.GroupId is Guid scheduledGroupId)
            {
                var thesis = await FindGroupThesisAsync(scheduledGroupId);

                if (thesis != null) 
                {
                    thesis.UpdatedAt = DateTime.UtcNow;
                    thesis.Status = "Scheduled";
                }
                    
            }

            await _db.Schedules.AddAsync(schedule);
            await _db.SaveChangesAsync();
            return true;
        }

        public async Task<bool> UpdateScheduleAsync(Schedule schedule)
        {
           // No assigns since it was already updated from the mapper.

            var hasConflict = await _db.Schedules
                    .AnyAsync(s => s.ScheduleId != schedule.ScheduleId &&
                              s.Date == schedule.Date &&
                              s.RoomVenue == schedule.RoomVenue &&
                              s.StartTime < schedule.EndingTime &&
                              s.EndingTime > schedule.StartTime);
            if (hasConflict) return false;

            if (await HasPanelistConflictAsync(schedule, [schedule.ScheduleId])) return false;

            await _db.SaveChangesAsync();
            return true;
        }

        public async Task<bool> DeleteScheduleAsync(Guid id)
        {
            var result = await _db.Schedules.FindAsync(id);
            if (result == null) return false;

            // CreateScheduleAsync stamps the group's thesis "Scheduled" —
            // removing the schedule must take the thesis back out of that
            // state, or it stays "Scheduled" forever. Only touch a thesis
            // still marked "Scheduled" (an admin may have moderated it since
            // the defense was booked). The pre-schedule value isn't stored,
            // so reconstruct it from the lifecycle timestamps: the most
            // recently stamped stage wins (ingest stamps Approved then
            // Indexed milliseconds apart, so an ingested thesis lands on
            // "Indexed"; an untouched submission has no stamps → "Pending").
            if (result.GroupId is Guid groupId)
            {
                var thesis = await FindGroupThesisAsync(groupId);

                if (thesis != null &&
                    string.Equals(thesis.Status, "Scheduled", StringComparison.OrdinalIgnoreCase))
                {
                    thesis.Status = DeriveStatusBeforeSchedule(thesis);
                    thesis.UpdatedAt = DateTime.UtcNow;
                }
            }

            _db.Schedules.Remove(result);
            await _db.SaveChangesAsync();
            return true;

        }

        /// <summary>
        /// The thesis owned by <paramref name="groupId"/>. Legacy submissions
        /// stored no Thesis.GroupId — the group leader's own upload stands in,
        /// so both the "Scheduled" status flip and its rollback on delete reach
        /// rows surfaced by the schedulable pending-list fallback.
        /// </summary>
        private async Task<Thesis?> FindGroupThesisAsync(Guid groupId)
        {
            var thesis = await _db.Theses
                .FirstOrDefaultAsync(t => t.GroupId == groupId);
            if (thesis != null) return thesis;

            var leaderId = await _db.ResearchGroups
                .Where(rg => rg.Id == groupId)
                .Select(rg => rg.LeaderId)
                .FirstOrDefaultAsync();
            if (string.IsNullOrWhiteSpace(leaderId)) return null;

            return await _db.Theses
                .Where(t => t.GroupId == null && t.UploadedById == leaderId)
                .OrderByDescending(t => t.SubmittedAt)
                .FirstOrDefaultAsync();
        }

        private static string DeriveStatusBeforeSchedule(Thesis thesis)
        {
            // The most recent lifecycle stamp wins. "Revision" used to be
            // missing here, so a For-Revision thesis whose only stamp was
            // RejectedAt came back as "Rejected" after its schedule was
            // deleted instead of rejoining the pending rail.
            (DateTime? At, string Status)[] stages =
            [
                (thesis.ReviewedAt, "Under Review"),
                (thesis.ApprovedAt, "Approved"),
                (thesis.RejectedAt, "Rejected"),
                (thesis.RevisionAt, "Revision"),
                (thesis.IndexedAt, "Indexed"),
            ];

            var reached = stages
                .Where(stage => stage.At != null)
                .OrderByDescending(stage => stage.At)
                .FirstOrDefault();

            return reached.Status ?? "Pending";
        }

    }
}
