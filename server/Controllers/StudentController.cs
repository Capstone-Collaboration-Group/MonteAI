using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using server.Services.Interfaces;

namespace server.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    public class StudentController
    (
        IStudentService _service,
        ILogger<StudentController> _logger
    ) : ControllerBase
    {
        /// <summary>
        /// Student directory for research-group invitations. Students are
        /// always scoped to their own program and may only look classmates up
        /// by exact full name or student number; Staff may optionally filter.
        /// </summary>
        [HttpGet]
        [Authorize(Roles = "Student,Faculty,ProgramHead,Admin")]
        public async Task<IActionResult> GetStudents(
            [FromQuery] string? search,
            [FromQuery] string? program,
            [FromQuery] bool exact = false)
        {
            var uid = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var role = User.FindFirstValue(ClaimTypes.Role);

            if (role == "Student")
            {
                if (string.IsNullOrEmpty(uid)) return Unauthorized();

                var me = await _service.GetProfileByIdAsync(uid);
                if (me is null) return Forbid();

                // Students may only see classmates in their own program, and
                // only after an exact lookup — never as a browsable list.
                program = me.Program;
                exact = true;
            }

            var result = await _service.GetDirectoryAsync(search, program, exact);

            _logger.LogInformation("Fetched {count} students for directory", result.Count());
            return Ok(result);
        }

        [HttpGet("{id}")]
        [Authorize(Roles = "Student,Faculty,ProgramHead,Admin")]
        public async Task<IActionResult> GetStudent(string id)
        {
            var result = await _service.GetProfileByIdAsync(id);

            if (result is null)
                return NotFound(new { Message = "Student Not Found" });

            // Students may only view classmates in their own program (same rule as GetStudents).
            // Faculty / ProgramHead / Admin can view any student.
            if (User.FindFirstValue(ClaimTypes.Role) == "Student")
            {
                var uid = User.FindFirstValue(ClaimTypes.NameIdentifier);
                if (string.IsNullOrEmpty(uid)) return Unauthorized();

                var me = await _service.GetProfileByIdAsync(uid);
                if (me is null) return Forbid();

                // Same response as "not found" so other programs' students cannot be enumerated.
                if (me.Program != result.Program)
                    return NotFound(new { Message = "Student Not Found" });
            }

            return Ok(result);
        }
    }
}