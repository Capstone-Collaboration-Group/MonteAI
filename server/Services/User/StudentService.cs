using AutoMapper;
using server.Models.Entities;
using server.Models.DTOs.User;
using server.Models.DTOs.Student;
using server.Mappings;
using server.Repositories.Interfaces;
using server.Services.Interfaces;

namespace server.Services.User
{
    public class StudentService : IStudentService
    {
        private readonly IStudentRepository _repo;
        private readonly ILogger<StudentService> _logger;
        private readonly IMapper _mapper;

        public StudentService(IStudentRepository repo, ILogger<StudentService> logger, IMapper mapper)
        {
            _repo = repo;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<UserResponseDto?> GetByIdAsync(string id)
        {
            var student = await _repo.GetByIdAsync(id);
            if (student == null) return null;

            return _mapper.Map<UserResponseDto>(student);
        }

        public async Task<string?> GetEmailByStudentNumberAsync(string studentNumber)
        {
            var student = await _repo.GetByStudentNumberAsync(studentNumber);
            return student?.Email;
        }

        public async Task<IEnumerable<UserResponseDto>> GetAllAsync()
        {
            var students = await _repo.GetAllAsync();

            return _mapper.Map<IEnumerable<UserResponseDto>>(students);
        }

        public async Task<UserResponseDto?> UpdateAsync(string id, UpdateUserDto dto)
        {
            var student = await _repo.GetByIdAsync(id);
            if (student == null) return null;

            _mapper.Map(dto, student);

            student.UpdatedAt = DateTime.UtcNow;

            await _repo.UpdateAsync(student);

            _logger.LogInformation("Student Updated: {Id}", id);

            return _mapper.Map<UserResponseDto>(student);
        }

        public async Task<bool> DeactivateAsync(string id)
        {
            var student = await _repo.GetByIdAsync(id);
            if (student == null) return false;

            student.IsActive = false;
            student.UpdatedAt = DateTime.UtcNow;

            await _repo.UpdateAsync(student);

            _logger.LogInformation("Student Active Status Updated: {id}", id);

            return true;

        }

        public async Task<IEnumerable<StudentResponseDto>> GetDirectoryAsync(string? search, string? program, bool exact = false)
        {
            var students = (await _repo.GetAllAsync()).ToList();

            if (!string.IsNullOrWhiteSpace(program))
            {
                var normalized = program.Trim();
                students = students
                    .Where(s => string.Equals(
                        s.Program?.Trim(),
                        normalized,
                        StringComparison.OrdinalIgnoreCase))
                    .ToList();
            }

            // Exact mode is lookup-only: a blank or partial query never
            // reveals a classmate, so the directory cannot be browsed.
            if (exact)
            {
                if (string.IsNullOrWhiteSpace(search))
                    return [];

                var exactQuery = search.Trim();
                students = students
                    .Where(s => MatchesExactStudentLookup(s, exactQuery))
                    .ToList();

                return _mapper.Map<IEnumerable<StudentResponseDto>>(students);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var query = search.Trim().ToLowerInvariant();
                students = students
                    .Where(s =>
                        $"{s.FirstName} {s.MiddleInitial} {s.LastName} {s.Suffix}"
                            .ToLowerInvariant()
                            .Contains(query) ||
                        (s.StudentNumber ?? string.Empty)
                            .ToLowerInvariant()
                            .Contains(query))
                    .ToList();
            }

            return _mapper.Map<IEnumerable<StudentResponseDto>>(students);
        }

        private static bool MatchesExactStudentLookup(Student student, string query)
        {
            var normalizedQuery = NormalizeLookupValue(query);
            if (normalizedQuery.Length == 0) return false;

            if (NormalizeLookupValue(student.StudentNumber ?? string.Empty) == normalizedQuery)
                return true;

            return StudentLookupNames(student)
                .Any(name => NormalizeLookupValue(name) == normalizedQuery);
        }

        private static IEnumerable<string> StudentLookupNames(Student student)
        {
            var first = student.FirstName?.Trim() ?? string.Empty;
            var middle = (student.MiddleInitial?.ToString() ?? string.Empty).Trim().TrimEnd('.');
            var last = student.LastName?.Trim() ?? string.Empty;
            var suffix = (student.Suffix ?? string.Empty).Trim().TrimEnd('.');

            yield return JoinLookupParts(first, middle, last, suffix);
            yield return JoinLookupParts(first, last, suffix);
            yield return JoinLookupParts(first, middle, last);
            yield return JoinLookupParts(first, last);
        }

        private static string JoinLookupParts(params string[] parts)
            => string.Join(" ", parts.Where(part => !string.IsNullOrWhiteSpace(part)));

        private static string NormalizeLookupValue(string value)
        {
            var lowered = value.Trim().ToLowerInvariant();
            var cleaned = new string(lowered
                .Select(c => char.IsLetterOrDigit(c) || char.IsWhiteSpace(c) ? c : ' ')
                .ToArray());
            return string.Join(" ", cleaned.Split(
                ' ',
                StringSplitOptions.RemoveEmptyEntries));
        }

        public async Task<StudentResponseDto?> GetProfileByIdAsync(string id)
        {
            var student = await _repo.GetByIdAsync(id);
            return student == null ? null : _mapper.Map<StudentResponseDto>(student);
        }

    }
}
