using AutoMapper;
using FirebaseAdmin.Auth;
using server.Models.DTOs.Faculty;
using server.Models.DTOs.User;
using server.Models.Entities;
using server.Repositories.Interfaces;
using server.Services.Interfaces;

namespace server.Services.User
{
    public class FacultyService : IFacultyService
    {
        private readonly IFacultyRepository _repo;
        private readonly ILogger<FacultyService> _logger;
        private readonly IMapper _mapper;

        public FacultyService(IFacultyRepository repo, ILogger<FacultyService> logger, IMapper mapper)
        {
            _repo = repo;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<IEnumerable<UserResponseDto>> GetAllAsync()
        {
            var result = await _repo.GetAllFacultyAsync();
            // The Faculty table also stores internal panelist and guest
            // reviewer rows (Role = "Panelist" / "Guest"). They belong to the
            // panelist pool, not the faculty directory.
            var facultyOnly = result.Where(f =>
                !string.Equals(f.Role, "Panelist", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(f.Role, "Guest", StringComparison.OrdinalIgnoreCase));
            var dto = _mapper.Map<IEnumerable<UserResponseDto>>(facultyOnly);
            _logger.LogInformation("Fetched {count} faculties", dto.Count());

            return dto;
        }

        public async Task<UserResponseDto?> GetByIdAsync(string id)
        {
 
            var result = await _repo.GetFacultyByIdAsync(id);
            _logger.LogInformation("result is {result}", result);
            var dto = _mapper.Map<UserResponseDto>(result);

 

            return dto;
        }

        public async Task<bool> CreateAsync(RegisterUserDto createDto)
        {
            var faculty = _mapper.Map<Faculty>(createDto);
            faculty.PrivacyNoticeVersion = createDto.PrivacyNoticeVersion;
            faculty.PrivacyNoticeAcceptedAt = DateTime.UtcNow;
            faculty.TermsVersion = createDto.TermsVersion;
            faculty.TermsAcceptedAt = DateTime.UtcNow;
            faculty.CreatedAt = DateTime.UtcNow;
            faculty.UpdatedAt = DateTime.UtcNow;
            faculty.IsActive = true;
            var result = await _repo.CreateFacultyAsync(faculty);

            _logger.LogInformation("Created Faculty with Id: {Id}", faculty.Id);
            return result;
        }
        public async Task<bool> UpdateAsync(UpdateUserDto updateDto, string id)
        {
            var faculty = _mapper.Map<Faculty>(updateDto);
            faculty.UpdatedAt = DateTime.UtcNow;
            var result = await _repo.UpdateFacultyAsync(faculty, id);
 

            return result;
        }
        public async Task<bool> DeleteAsync(string id)
        {
            var faculty = await _repo.GetFacultyByIdAsync(id);
            if (faculty is null) return false;

            // Guest panelist delete: only external reviewer accounts
            // (Role = "Guest") may be deleted here. Faculty / internal panelist /
            // program head / admin rows are managed through their own flows.
            if (!string.Equals(faculty.Role, "Guest", StringComparison.OrdinalIgnoreCase))
            {
                _logger.LogInformation(
                    "Faculty delete rejected — only Guest panelist accounts can be deleted. Id: {Id}",
                    id);
                return false;
            }

            var result = await _repo.DeleteFacultyAsync(id);
            if (!result) return false;

            // Remove the underlying Firebase sign-in account so the guest can no
            // longer authenticate. Best-effort: the DB row is the source of truth.
            try
            {
                await FirebaseAuth.DefaultInstance.DeleteUserAsync(id);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to delete Firebase user for deleted guest panelist {Id}", id);
            }

            _logger.LogInformation("Guest panelist with Id: {id} deleted successfully", id);
            return true;
        }

    }
}