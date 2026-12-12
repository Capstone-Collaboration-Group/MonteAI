using AutoMapper;
using server.Models.DTOs.PanelistSchedule;
using server.Models.DTOs.Schedule;
using server.Models.Entities;
using server.Repositories.Interfaces;
using server.Services.Interfaces;
using NotificationKinds = server.Models.Entities.NotificationKinds;

namespace server.Services.Schedules
{
    public class DailyPanelService : IDailyPanelService
    {
        private readonly IDailyPanelRepository _repo;
        private readonly IScheduleRepository _scheduleRepo;
        private readonly IMapper _mapper;
        private readonly IFacultyRepository _facultyRepo;
        private readonly IProgramHeadRepository _programHeadRepo;
        private readonly IAdminRepository _adminRepo;
        private readonly INotificationService _notifications;
        private readonly ILogger<DailyPanelService> _logger;

        public DailyPanelService(
            IDailyPanelRepository repo,
            IScheduleRepository scheduleRepo,
            IMapper mapper,
            IFacultyRepository facultyRepo,
            IProgramHeadRepository programHeadRepo,
            IAdminRepository adminRepo,
            INotificationService notifications,
            ILogger<DailyPanelService> logger)
        {
            _repo = repo;
            _scheduleRepo = scheduleRepo;
            _mapper = mapper;
            _facultyRepo = facultyRepo;
            _programHeadRepo = programHeadRepo;
            _adminRepo = adminRepo;
            _notifications = notifications;
            _logger = logger;
        }

        public async Task<DailyPanelResponseDto?> GetByDateAsync(DateOnly date)
        {
            var rows = await _repo.GetByDateAsync(date);
            if (rows.Count == 0) return null;

            var names = await BuildPanelistNamesAsync();
            return new DailyPanelResponseDto
            {
                Date = date,
                Panelists = rows.Select(row => new DailyPanelistResponseDto
                {
                    PanelistId = row.PanelistId,
                    PanelistType = row.PanelistType,
                    Role = row.Role,
                    PanelistName = names.TryGetValue(row.PanelistId, out var name)
                        ? name
                        : string.Empty,
                }).ToList(),
            };
        }

        public async Task<bool> UpsertAsync(UpsertDailyPanelDto dto)
        {
            // Same "never write defaults" spirit as ScheduleService.CreateAsync,
            // plus panel-shape guards so a hand-rolled API call can't save a
            // broken panel the rail would refuse to drag with.
            if (dto.Date == default) return false;

            var entries = dto.Panelists
                .Where(p => !string.IsNullOrWhiteSpace(p.PanelistId))
                .Select(p => new CreatePanelistEntryDto
                {
                    PanelistId = p.PanelistId.Trim(),
                    PanelistType = p.PanelistType,
                    Role = string.IsNullOrWhiteSpace(p.Role) ? null : p.Role.Trim(),
                })
                .ToList();

            if (entries.Count < 3 || entries.Count != dto.Panelists.Count) return false;
            if (entries.Select(p => p.PanelistId).Distinct(StringComparer.OrdinalIgnoreCase).Count() != entries.Count)
                return false;

            // The rail always captures roles; when they are present the panel
            // must have exactly one chair (mirrors the rail's drag guard).
            var anyRole = entries.Any(p => p.Role is not null);
            if (anyRole)
            {
                var chairs = entries.Count(p =>
                    string.Equals(p.Role, "Panel Chairperson", StringComparison.OrdinalIgnoreCase));
                if (chairs != 1) return false;
            }

            var rows = entries.Select(entry =>
            {
                var row = _mapper.Map<DailyPanel>(entry);
                row.AssignedBy = dto.AssignedBy ?? string.Empty;
                row.CreatedAt = DateTime.UtcNow;
                return row;
            }).ToList();

            if (!await _repo.ReplaceAsync(dto.Date, rows)) return false;

            await PushToScheduledDefensesAsync(dto.Date, entries);
            return true;
        }

        public async Task<bool> DeleteAsync(DateOnly date)
        {
            // Default-only: booked defenses keep the panel they were given.
            return await _repo.DeleteAsync(date);
        }

        /// <summary>
        /// Replaces the panel on every defense already booked that date. Runs
        /// best-effort AFTER the default is saved — a notification or push
        /// failure logs and skips, it never fails the save itself.
        /// </summary>
        private async Task PushToScheduledDefensesAsync(
            DateOnly date,
            IReadOnlyCollection<CreatePanelistEntryDto> entries)
        {
            try
            {
                var schedules = await _scheduleRepo.GetSchedulesByDateAsync(date);
                if (schedules.Count == 0) return;

                var incoming = entries.ToDictionary(
                    e => e.PanelistId,
                    e => e.Role ?? string.Empty,
                    StringComparer.OrdinalIgnoreCase);

                foreach (var schedule in schedules)
                {
                    var current = schedule.Panelists.ToDictionary(
                        p => p.PanelistId,
                        p => p.Role ?? string.Empty,
                        StringComparer.OrdinalIgnoreCase);

                    // Same people in the same roles → leave the row (and its
                    // createdAt / notifications) alone.
                    if (current.Count == incoming.Count &&
                        incoming.All(pair => current.TryGetValue(pair.Key, out var role) && role == pair.Value))
                        continue;

                    var removed = current.Keys
                        .Where(id => !incoming.ContainsKey(id))
                        .ToList();

                    var fresh = entries.Select(entry =>
                    {
                        var row = _mapper.Map<PanelistSchedule>(entry);
                        row.ScheduleId = schedule.ScheduleId;
                        return row;
                    }).ToList();

                    await _scheduleRepo.ReplacePanelistsAsync(schedule, fresh);

                    var newcomers = entries
                        .Select(e => e.PanelistId)
                        .Where(id => !current.ContainsKey(id))
                        .Distinct()
                        .ToList();
                    if (newcomers.Count > 0)
                        await NotifyPanelistsAsync(schedule, newcomers);

                    _logger.LogInformation(
                        "Day panel pushed to schedule {ScheduleId} on {Date} (+{Added} / -{Removed})",
                        schedule.ScheduleId, date, newcomers.Count, removed.Count);
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex,
                    "Failed to push the {Date} day panel onto booked defenses — skipped",
                    date);
            }
        }

        // Best-effort: lookup failure logs + skips, never fails the push.
        private async Task NotifyPanelistsAsync(Schedule schedule, IReadOnlyCollection<string> panelistIds)
        {
            try
            {
                var when = $"{schedule.Date:MMMM d, yyyy}, {schedule.StartTime:h:mm tt}–{schedule.EndingTime:h:mm tt}";
                var groupName = schedule.ResearchGroup?.GroupName ?? "a research group";
                var body = $"You have been assigned as a panelist for the thesis defense of \"{groupName}\" on {when} at {schedule.RoomVenue}.";

                await _notifications.NotifyManyAsync(
                    panelistIds, NotificationKinds.PanelistAssigned, "Assigned as panelist", body,
                    NotificationKinds.TargetSchedule, schedule.ScheduleId.ToString());
            }
            catch (Exception ex)
            {
                _logger.LogError(ex,
                    "Failed to build panelist assignment notification for schedule {ScheduleId} — skipped",
                    schedule.ScheduleId);
            }
        }

        // PanelistId points at one of three role tables — resolve every id to a
        // readable "First M. Last Suffix" (same approach as ScheduleService).
        private async Task<Dictionary<string, string>> BuildPanelistNamesAsync()
        {
            var names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

            foreach (var faculty in await _facultyRepo.GetAllFacultyAsync())
                names[faculty.Id] = FormatName(faculty);
            foreach (var programHead in await _programHeadRepo.GetAllProgramHeadsAsync())
                names[programHead.Id] = FormatName(programHead);
            foreach (var admin in await _adminRepo.GetAllAdminsAsync())
                names[admin.Id] = FormatName(admin);

            return names;
        }

        private static string FormatName(server.Models.Entities.User user)
            => string.Join(" ", new[]
            {
                user.FirstName,
                user.MiddleInitial is null ? null : $"{user.MiddleInitial}.",
                user.LastName,
                user.Suffix
            }.Where(part => !string.IsNullOrWhiteSpace(part)));
    }
}
