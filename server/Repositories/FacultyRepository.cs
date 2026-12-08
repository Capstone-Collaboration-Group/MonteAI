using Microsoft.EntityFrameworkCore;
using server.Data;
using server.Models.Entities;
using server.Repositories.Interfaces;

namespace server.Repositories
{
    public class FacultyRepository : IFacultyRepository
    {
        private readonly AppDbContext _db;

        public FacultyRepository(AppDbContext db)
        {
            _db = db;
        }

        // GetAllFacultyAsync 
        public async Task<IEnumerable<Faculty>> GetAllFacultyAsync() => await _db.Faculties.ToListAsync();

        // GetFacultyByIdAsync
        public async Task<Faculty?> GetFacultyByIdAsync(string id) => await _db.Faculties.FindAsync(id);

        // CreateFacultyAsync
        public async Task<bool> CreateFacultyAsync(Faculty faculty)
        {
            var result = await _db.Faculties.FindAsync(faculty.Id);
            if (result != null) return false;
            await _db.Faculties.AddAsync(faculty);

            await _db.SaveChangesAsync();
            return true;
        }

        // UpdateFacultyAsync — partial update: only non-null fields are written
        public async Task<bool> UpdateFacultyAsync(Faculty faculty, string id,
            bool clearMiddleInitial = false, bool clearSuffix = false)
        {
            var result = await _db.Faculties.FindAsync(id);
            if (result == null) return false;
            // Eww ampangit, needs refactor
            if (faculty.FirstName != null) result.FirstName = faculty.FirstName;
            if (clearMiddleInitial || faculty.MiddleInitial != null) result.MiddleInitial = faculty.MiddleInitial;
            if (faculty.LastName != null) result.LastName = faculty.LastName;
            if (faculty.Email != null) result.Email = faculty.Email;
            if (clearSuffix || faculty.Suffix != null) result.Suffix = faculty.Suffix;
            if (faculty.Role != null) result.Role = faculty.Role;
            if (faculty.Institute != null) result.Institute = faculty.Institute;
            if (faculty.IsActive != null) result.IsActive = faculty.IsActive;
            result.UpdatedAt = faculty.UpdatedAt;

            await _db.SaveChangesAsync();

            return true;
        }

        public async Task<FacultyDeletionResult> DeleteFacultyAsync(string id)
        {
            // Guard the delete in the same statement. Adviser deletion would
            // unassign the group; uploader and panelist IDs have no user FK.
            var deleted = await _db.Faculties.Where(f => f.Id == id &&
                !_db.ResearchGroups.Any(g => g.AdviserId == f.Id) &&
                !_db.PanelistSchedules.Any(p => p.PanelistId == f.Id) &&
                !_db.Theses.Any(t => t.UploadedById == f.Id) &&
                !_db.ThesisVersions.Any(v => v.UploadedById == f.Id))
                .ExecuteDeleteAsync();

            if (deleted > 0) return FacultyDeletionResult.Deleted;
            return await _db.Faculties.AnyAsync(f => f.Id == id)
                ? FacultyDeletionResult.InUse
                : FacultyDeletionResult.NotFound;
        }
    }
}
