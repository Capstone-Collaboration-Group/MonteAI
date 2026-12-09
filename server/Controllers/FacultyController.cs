using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using server.Models.DTOs.Faculty;
using server.Models.Entities;
using server.Services.Interfaces;
 
namespace server.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    // Admin/Faculty/ProgramHead only. No space after the commas: the role
    // strings are matched verbatim against the token's role claim.
    [Authorize(Roles ="Admin,Faculty,ProgramHead")]
    public class FacultyController
    (   IFacultyService _service,
        ILogger<FacultyController> _logger
    ) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> GetAllFaculties()
        {
            var result = await _service.GetAllAsync();
            if (result is null) return BadRequest("Bad Request. Try Again Later...");

            _logger.LogInformation("Fetched {count} Faculties", result.Count());
            return Ok(result);
        }
        [HttpGet("{id}")]
        public async Task<IActionResult> GetFacultyById(string id)
        {
            var result = await _service.GetByIdAsync(id);
            if (result is null) return NotFound($"Faculty with Id {id} is not found");

            _logger.LogInformation("Faculty With Id {id} fetched.", result.Id);
            return Ok(result);

        }
        // Staff creation uses POST /auth/accounts for Firebase provisioning and consent.

        [HttpPatch("update/{id}")]
        public async Task<IActionResult> UpdateFaculty([FromBody] UpdateFacultyDto dto, string id)
        {
            if (!User.IsInRole("Admin") && !User.IsInRole("ProgramHead") &&
                User.FindFirstValue(ClaimTypes.NameIdentifier) != id)
                return Forbid();

            var account = await _service.GetByIdAsync(id);
            if (account is null) return NotFound(new { Message = "Account not found." });

            if (dto.FirstName?.Trim() == "" || dto.LastName?.Trim() == "")
                return BadRequest(new { Message = "First and last names must not be blank." });

            if (dto.Institute is not null)
            {
                if (string.Equals(account.Role, "Guest", StringComparison.OrdinalIgnoreCase))
                    return BadRequest(new { Message = "Guest panelists cannot be assigned to an institute." });

                if (dto.Institute.Trim() is not ("ICS" or "IBE" or "ITE"))
                    return BadRequest(new { Message = "Institute must be ICS, IBE, or ITE." });
            }

            if (!await _service.UpdateProfileAsync(dto, id))
                return NotFound(new { Message = "Account not found." });

            _logger.LogInformation("Faculty directory profile updated: {Id}", id);
            return Ok(new { Message = "Account updated successfully.", result = true });
        }
        [HttpDelete("delete/{id}")]
        [Authorize(Roles = "Admin,ProgramHead")]
        public async Task<IActionResult> DeleteFaculty(string id)
        {
            var result = await _service.DeleteAsync(id);
            if (result == FacultyDeletionResult.NotFound)
                return NotFound(new { Message = "Account not found." });
            if (result == FacultyDeletionResult.InUse)
                return Conflict(new { Message = "This account is linked to a research group, thesis submission, or defense schedule and cannot be removed." });

            _logger.LogInformation("Faculty directory account removed: {Id}", id);
            return Ok(new { Message = "Account removed successfully.", result = true });
        }
    }
}
