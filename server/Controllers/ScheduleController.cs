
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

using server.Models.DTOs.Schedule;
using server.Models.Exceptions;
using server.Services.Interfaces;

namespace server.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    public class ScheduleController
    (
        IScheduleService _service,
        IDailyPanelService _dailyPanelService,
        ILogger<ScheduleController> _logger
    ): ControllerBase
    {
        /// <summary>
        /// Roles the scheduling UI offers — and the only ones the proceedings
        /// print in Section II. Null/empty is allowed for legacy rows.
        /// </summary>
        private static readonly string[] PanelRoles =
        {
            "Panel Chairperson",
            "Panel Member",
            "Capstone Adviser",
        };

        private static string? FindInvalidPanelRole(IEnumerable<string?> roles) =>
            roles
                .Where(role => !string.IsNullOrWhiteSpace(role))
                .Select(role => role!.Trim())
                .FirstOrDefault(role => !PanelRoles.Contains(role, StringComparer.OrdinalIgnoreCase));


        [HttpGet]
        public async Task<IActionResult> GetAllSchedules()
        {
            var result = await _service.GetAllAsync();
            if (result is null) return BadRequest(new { Message = "Bad Request... Please try again later" });

            return Ok(result);
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetScheduleById(Guid id)
        {
            var result = await _service.GetByIdAsync(id);
            if (result is null) return NotFound(new { Message = "Schedule is not Found" });

            _logger.LogInformation("Fetched Scheduel with Id: {id}", id);
            return Ok(result);
        }
        [HttpPost("create")]
        [Authorize(Roles = "Admin,ProgramHead")]
        public async Task<IActionResult> CreateSchedule([FromBody] CreateScheduleDto dto)
        {
            var badRole = FindInvalidPanelRole(dto.Panelists.Select(p => p.Role));
            if (badRole != null)
                return BadRequest(new
                {
                    Message = $"Unknown panel role \"{badRole}\". Expected one of: {string.Join(", ", PanelRoles)}.",
                });

            try
            {
                var result = await _service.CreateAsync(dto);
                if(result)
                {
                    _logger.LogInformation("Schedule Created Successfully");
                    return Ok(new { Message = "Schedule Created Successfully", result });
                }

                return BadRequest(new { Message = "That timeslot is taken, or one of the panelists is already booked that day.", result });
            }
            catch (ScheduleAlreadyExistsException ex)
            {
                _logger.LogWarning(ex, "Rejected duplicate schedule for research group {GroupId}", ex.GroupId);
                return Conflict(new { Message = ex.Message });
            }
        }
        [HttpPatch("update/{id}")]
        [Authorize(Roles = "Admin,ProgramHead")]
        public async Task<IActionResult> UpdateSchedule([FromBody] UpdateScheduleDto dto, Guid id)
        {
            if (dto.Panelists != null)
            {
                var badRole = FindInvalidPanelRole(dto.Panelists.Select(p => p.Role));
                if (badRole != null)
                    return BadRequest(new
                    {
                        Message = $"Unknown panel role \"{badRole}\". Expected one of: {string.Join(", ", PanelRoles)}.",
                    });
            }

            var result = await _service.UpdateAsync(dto, id);
            if(result)
            {
                _logger.LogInformation("Performed Schedule Update on Id: {id}", id);
                return Ok(new { Message = "Schedule Update Successful " });
            }
            return BadRequest(new { Message = "Bad Request... A schedule has already occupied that timeslot or one of the panelists is already booked that day" });
        }
        [HttpPatch("update-times/{id}")]
        [Authorize(Roles = "Admin,ProgramHead")]
        public async Task<IActionResult> UpdateScheduleTimes([FromBody] UpdateScheduleTimesDto dto, Guid id)
        {
            var result = await _service.UpdateTimesAsync(id, dto);
            if (result)
            {
                _logger.LogInformation("Performed Schedule Time Update on Id: {id}", id);
                return Ok(new { Message = "Schedule Time Update Successful " });
            }
            return BadRequest(new { Message = "Bad Request... A schedule has already occupied that timeslot or one of the panelists is already booked that day" });
        }
        [HttpDelete("delete/{id}")]
        [Authorize(Roles = "Admin,ProgramHead")]
        public async Task<IActionResult> DeleteSchedule(Guid id)
        {
            var result = await _service.DeleteAsync( id);
            if (result)
            {
                _logger.LogInformation("Performed Schedule Deletion  on Id: {id}", id);
                return Ok(new { Message = "Schedule Deletion Successful " });
            }
            return BadRequest(new { Message = "Bad Request... Please try again later" });
        }

        // ── Day panel: the defense panel assigned to a whole date ────────────
        // The pending rail's "panel for this day" default. Saving it also
        // replaces the panelists on the defenses already booked that date.

        [HttpGet("daily-panel")]
        public async Task<IActionResult> GetDailyPanel([FromQuery] string? date)
        {
            // Bound as a string on purpose: DateOnly query binding is not
            // guaranteed on every target framework, and yyyy-MM-dd is what
            // every frontend sends.
            if (!DateOnly.TryParse(date, out var parsed))
                return BadRequest(new { Message = "A date is required (yyyy-MM-dd)." });

            var result = await _dailyPanelService.GetByDateAsync(parsed);
            // No panel saved for that date is a normal state, not an error.
            return Ok(result);
        }

        [HttpPut("daily-panel")]
        [Authorize(Roles = "Admin,ProgramHead")]
        public async Task<IActionResult> UpsertDailyPanel([FromBody] UpsertDailyPanelDto dto)
        {
            var badRole = FindInvalidPanelRole(dto.Panelists.Select(p => p.Role));
            if (badRole != null)
                return BadRequest(new
                {
                    Message = $"Unknown panel role \"{badRole}\". Expected one of: {string.Join(", ", PanelRoles)}.",
                });

            var result = await _dailyPanelService.UpsertAsync(dto);
            if (result)
            {
                _logger.LogInformation("Saved day panel for {Date}", dto.Date);
                return Ok(new { Message = "Panel saved for this day" });
            }
            return BadRequest(new
            {
                Message = "A day panel needs at least 3 panelists, no duplicates, and exactly one Panel Chairperson.",
            });
        }

        [HttpDelete("daily-panel/{date}")]
        [Authorize(Roles = "Admin,ProgramHead")]
        public async Task<IActionResult> DeleteDailyPanel(string date)
        {
            if (!DateOnly.TryParse(date, out var parsed))
                return BadRequest(new { Message = "Invalid date — expected yyyy-MM-dd." });

            var result = await _dailyPanelService.DeleteAsync(parsed);
            if (result)
            {
                _logger.LogInformation("Cleared day panel for {Date}", parsed);
                return Ok(new { Message = "Day panel cleared" });
            }
            return BadRequest(new { Message = "No panel is saved for that date." });
        }


    }
}
