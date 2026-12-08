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
            return _mapper.Map<UserResponseDto>(result);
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
        public Task<bool> UpdateProfileAsync(UpdateFacultyDto dto, string id)
        {
            var faculty = new Faculty
            {
                FirstName = dto.FirstName?.Trim(),
                LastName = dto.LastName?.Trim(),
                MiddleInitial = string.IsNullOrEmpty(dto.MiddleInitial)
                    ? null : char.ToUpperInvariant(dto.MiddleInitial[0]),
                Suffix = string.IsNullOrWhiteSpace(dto.Suffix) ? null : dto.Suffix.Trim(),
                Institute = dto.Institute?.Trim(),
                UpdatedAt = DateTime.UtcNow,
            };
            return _repo.UpdateFacultyAsync(faculty, id,
                clearMiddleInitial: dto.MiddleInitial == "",
                clearSuffix: dto.Suffix is not null && faculty.Suffix is null);
        }

        public async Task<FacultyDeletionResult> DeleteAsync(string id)
        {
            var result = await _repo.DeleteFacultyAsync(id);
            if (result != FacultyDeletionResult.Deleted) return result;

            // The app denies access once the profile is gone. Also clean up
            // the Firebase identity, as with the original guest removal flow.
            try
            {
                var auth = FirebaseAuth.DefaultInstance;
                if (auth is not null) await auth.DeleteUserAsync(id);
                else _logger.LogWarning("Firebase Auth unavailable for removed account {Id}", id);
            }
            catch (FirebaseAuthException ex) when (ex.AuthErrorCode == AuthErrorCode.UserNotFound)
            {
                // The sign-in identity was already removed.
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to delete Firebase user for removed account {Id}", id);
            }

            return result;
        }

    }
}
