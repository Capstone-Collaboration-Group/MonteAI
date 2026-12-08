using server.Models.DTOs.Faculty;
using server.Models.DTOs.User;
using server.Models.Entities;

namespace server.Services.Interfaces
{
    public interface IFacultyService
    {
        Task<IEnumerable<UserResponseDto>> GetAllAsync();
        Task<UserResponseDto?> GetByIdAsync(string id);
        Task<bool> CreateAsync(RegisterUserDto createDto);
        Task<bool> UpdateAsync(UpdateUserDto updateDto,string id);
        Task<bool> UpdateProfileAsync(UpdateFacultyDto dto, string id);
        Task<FacultyDeletionResult> DeleteAsync(string id);

    }
}
