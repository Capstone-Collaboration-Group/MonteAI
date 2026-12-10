using Microsoft.EntityFrameworkCore;
using server.Models.Entities;

namespace server.Data
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

        // Tables
        public DbSet<Admin> Admins { get; set; }
        public DbSet<Faculty> Faculties { get; set; }
        public DbSet<ProgramHead> ProgramHeads { get; set; }
        public DbSet<Student> Students { get; set; }
        public DbSet<ResearchGroup> ResearchGroups { get; set; }
        public DbSet<ResearchGroupInvitation> ResearchGroupInvitations { get; set; }
        public DbSet<Thesis> Theses { get; set; }
        public DbSet<Submission> Submissions { get; set; }
        public DbSet<Review> Reviews { get; set; }
        public DbSet<Schedule> Schedules { get; set; }
        public DbSet<PanelistSchedule> PanelistSchedules { get; set; }
        public DbSet<DailyPanel> DailyPanels { get; set; }
        public DbSet<ChatSession> ChatSessions { get; set; }

        public DbSet<Announcement> Announcements { get; set; }

        public DbSet<Notification> Notifications { get; set; }

        public DbSet<ThesisVersion> ThesisVersions { get; set; }

        public DbSet<ActivityLog> ActivityLogs { get; set; }
        public DbSet<ConsumedIdVerificationReceipt> ConsumedIdVerificationReceipts { get; set; }
        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);
            modelBuilder.Entity<Admin>(entity =>
            {
                entity.ToTable("Admins");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                      .HasMaxLength(128)
                      .ValueGeneratedNever(); // Firebase UID, we supply it
                entity.Property(e => e.Position)
                      .HasMaxLength(100);
                ConfigureTotp(entity);
            });

            modelBuilder.Entity<Faculty>(entity =>
            {
                entity.ToTable("Faculty");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                      .HasMaxLength(128)
                      .ValueGeneratedNever();
                entity.Property(e => e.Institute)
                      .HasMaxLength(100);
                ConfigureTotp(entity);
            });

            modelBuilder.Entity<ProgramHead>(entity =>
            {
                entity.ToTable("ProgramHeads");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                      .HasMaxLength(128)
                      .ValueGeneratedNever();
                entity.Property(e => e.Institute)
                      .HasMaxLength(100);
                entity.Property(e => e.ProgramHandled)
                      .HasMaxLength(100);
                ConfigureTotp(entity);
            });


            modelBuilder.Entity<Student>(entity =>
            {
                entity.ToTable("Students");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                      .HasMaxLength(128)
                      .ValueGeneratedNever();
                entity.Property(e => e.StudentNumber)
                      .HasMaxLength(20)
                      .IsRequired();
                entity.HasIndex(e => e.StudentNumber)
                      .IsUnique();                         
                entity.Property(e => e.Position)
                      .HasMaxLength(50);
                entity.Property(e => e.Institute)
                      .HasMaxLength(100);
                entity.Property(e => e.Program)
                      .HasMaxLength(100);
                entity.Property(e => e.Section)
                      .HasMaxLength(1);
                ConfigureTotp(entity);
            });

            modelBuilder.Entity<ConsumedIdVerificationReceipt>(entity =>
            {
                entity.ToTable("ConsumedIdVerificationReceipts");
                entity.HasKey(e => e.Jti);
                entity.Property(e => e.Jti)
                      .HasMaxLength(36)
                      .ValueGeneratedNever();
                entity.Property(e => e.FirebaseUid)
                      .HasMaxLength(128)
                      .IsRequired();
                entity.Property(e => e.RegistrationFingerprint)
                      .HasMaxLength(64)
                      .IsRequired();
                entity.Property(e => e.TemplateId)
                      .HasMaxLength(64)
                      .IsRequired();
                entity.HasIndex(e => e.FirebaseUid);
            });

            modelBuilder.Entity<ResearchGroup>(entity =>
            {
                entity.ToTable("ResearchGroups");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                      .HasDefaultValueSql("NEWID()");
                entity.Property(e => e.GroupName)
                      .HasMaxLength(100)
                      .IsRequired();
                entity.Property(e => e.ResearchTitle)
                      .HasMaxLength(255)
                      .IsRequired();
                entity.Property(e => e.AdviserId)
                      .HasMaxLength(128);
                entity.Property(e => e.LeaderId)
                      .HasMaxLength(128)
                      .IsRequired();
                entity.Property(e => e.CreatedAt)
                      .HasDefaultValueSql("GETUTCDATE()");
                entity.Property(e => e.UpdatedAt)
                      .HasDefaultValueSql("GETUTCDATE()");

                entity.HasMany(e => e.Students)
                      .WithOne(s => s.ResearchGroup)
                      .HasForeignKey(s => s.GroupId)
                      .OnDelete(DeleteBehavior.SetNull);

                entity.HasOne(e => e.Adviser)
                      .WithMany()
                      .HasForeignKey(e => e.AdviserId)
                      .OnDelete(DeleteBehavior.SetNull);

                entity.HasOne(e => e.Leader)
                      .WithMany()
                      .HasForeignKey(e => e.LeaderId)
                      .OnDelete(DeleteBehavior.Restrict);
            });

            modelBuilder.Entity<ResearchGroupInvitation>(entity =>
            {
                entity.ToTable("ResearchGroupInvitations");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.GroupId).IsRequired();
                entity.Property(e => e.LeaderId)
                      .HasMaxLength(128)
                      .IsRequired();
                entity.Property(e => e.StudentId)
                      .HasMaxLength(128)
                      .IsRequired();
                entity.Property(e => e.Status)
                      .HasMaxLength(20)
                      .IsRequired();
                entity.Property(e => e.CreatedAt).IsRequired();
                entity.Property(e => e.UpdatedAt).IsRequired();

                entity.HasOne(e => e.Group)
                      .WithMany(g => g.Invitations)
                      .HasForeignKey(e => e.GroupId)
                      .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(e => e.Student)
                      .WithMany(s => s.Invitations)
                      .HasForeignKey(e => e.StudentId)
                      .OnDelete(DeleteBehavior.Cascade);

                // Not unique: a student may be invited, decline, then be
                // invited again (each attempt is its own row). Only one row
                // per (group, student) may be Pending — enforced in the service.
                entity.HasIndex(e => new { e.GroupId, e.StudentId });
            });

            modelBuilder.Entity<Thesis>(entity =>
            {
                entity.ToTable("Theses");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                      .HasDefaultValueSql("NEWID()");
                entity.Property(e => e.Title)
                      .HasMaxLength(255)
                      .IsRequired();
                entity.Property(e => e.Abstract)
                      .IsRequired();
                entity.Property(e => e.FilePath)
                      .IsRequired();
                entity.Property(e => e.UploadedById)
                      .HasMaxLength(128)
                      .IsRequired();
                entity.Property(e => e.Status)
                      .HasMaxLength(15)
                      .HasDefaultValue("Pending")
                      .IsRequired();
                entity.Property(e => e.PineconeStatus)
                      .HasMaxLength(20)
                      .HasDefaultValue("None");
                entity.Property(e => e.UpdatedAt)
                      .HasDefaultValueSql("GETUTCDATE()");

                entity.HasMany(e => e.Submissions)
                      .WithOne(s => s.Thesis)
                      .HasForeignKey(s => s.ThesisId)
                      .OnDelete(DeleteBehavior.Cascade);

                entity.Property(e => e.GroupId)
                      .IsRequired(false);
                entity.HasOne(e => e.ResearchGroup)
                      .WithMany()
                      .HasForeignKey(e => e.GroupId)
                      .OnDelete(DeleteBehavior.Cascade);
            });

            modelBuilder.Entity<ThesisVersion>(entity =>
            {
                entity.ToTable("ThesisVersions");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                      .HasDefaultValueSql("NEWID()");

                entity.Property(e => e.VersionNumber)
                      .IsRequired();
                entity.Property(e => e.FilePath)
                      .HasMaxLength(2048);

                entity.Property(e => e.UploadedById)
                      .IsRequired()
                      .HasMaxLength(128);
                entity.Property(e => e.ChangeNote)
                      .HasMaxLength(500);

                entity.Property(e => e.UploadedAt)
                      .IsRequired()
                      .HasDefaultValueSql("GETUTCDATE()");
                entity.HasOne(e => e.Thesis)
                      .WithMany()
                      .HasForeignKey(e => e.ThesisId)
                      .OnDelete(DeleteBehavior.Cascade);

            });

            modelBuilder.Entity<Submission>(entity =>
            {
                entity.ToTable("Submissions");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                      .HasDefaultValueSql("NEWID()");
                entity.Property(e => e.StudentNumber)
                      .HasMaxLength(20)
                      .IsRequired();
                entity.Property(e => e.Notes)
                      .HasMaxLength(999);

                entity.HasOne(e => e.Student)
                      .WithMany()
                      .HasForeignKey(e => e.StudentNumber)
                      .HasPrincipalKey(s => s.StudentNumber) 
                      .OnDelete(DeleteBehavior.Restrict);
            });

            modelBuilder.Entity<Review>(entity =>
            {
                entity.ToTable("Reviews");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                      .HasDefaultValueSql("NEWID()");
                entity.Property(e => e.ReviewerId)
                      .HasMaxLength(128)
                      .IsRequired();
                entity.Property(e => e.Decision)
                      .HasMaxLength(20)
                      .IsRequired();
                entity.Property(e => e.Comments)
                      .HasMaxLength(1000);

                entity.HasOne(e => e.Thesis)
                      .WithMany()
                      .HasForeignKey(e => e.ThesisId)
                      .OnDelete(DeleteBehavior.Cascade);
            });

            modelBuilder.Entity<Schedule>(entity =>
            {
                entity.ToTable("Schedules");
                entity.HasKey(e => e.ScheduleId);
                entity.Property(e => e.ScheduleId)
                      .HasDefaultValueSql("NEWID()");
                entity.Property(e => e.ScheduledBy)
                      .HasMaxLength(128)
                      .IsRequired();
                entity.Property(e => e.RoomVenue)
                      .HasMaxLength(256)
                      .IsRequired();
                entity.Property(e => e.AdditionalInformation)
                      .HasMaxLength(256);

                entity.HasOne(e => e.ResearchGroup)
                      .WithMany(rg => rg.Schedules)
                      .HasForeignKey(e => e.GroupId)
                      .OnDelete(DeleteBehavior.SetNull);

                // Schedule → PanelistSchedules
                entity.HasMany(e => e.Panelists)
                      .WithOne(p => p.Schedule)
                      .HasForeignKey(p => p.ScheduleId)
                      .OnDelete(DeleteBehavior.Cascade);
            });

            modelBuilder.Entity<PanelistSchedule>(entity =>
            {
                  entity.ToTable("PanelistSchedules");

                  entity.HasKey(e => new { e.ScheduleId, e.PanelistId });

                  entity.Property(e => e.ScheduleId)
                  .IsRequired();

                  entity.Property(e => e.PanelistId)
                        .HasMaxLength(128)
                        .IsRequired();

                  entity.Property(e => e.PanelistType)
                        .HasConversion<string>()
                        .HasMaxLength(20)
                        .IsRequired();

                  entity.Property(e => e.Role)
                        .HasMaxLength(50);
                  
                  entity.Property(e => e.CreatedAt)
                        .HasDefaultValueSql("GETUTCDATE()");

            });

            // Day-level defense panel — one row per panelist per date. No FK:
            // a day panel outlives the defenses it seeds.
            modelBuilder.Entity<DailyPanel>(entity =>
            {
                  entity.ToTable("DailyPanels");

                  entity.HasKey(e => new { e.Date, e.PanelistId });

                  entity.Property(e => e.PanelistId)
                        .HasMaxLength(128)
                        .IsRequired();

                  entity.Property(e => e.PanelistType)
                        .HasConversion<string>()
                        .HasMaxLength(20)
                        .IsRequired();

                  entity.Property(e => e.Role)
                        .HasMaxLength(50);

                  entity.Property(e => e.AssignedBy)
                        .HasMaxLength(128)
                        .IsRequired();

                  entity.Property(e => e.CreatedAt)
                        .HasDefaultValueSql("GETUTCDATE()");
            });

            modelBuilder.Entity<ChatSession>(entity =>
            {
                entity.ToTable("ChatSessions");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                      .HasDefaultValueSql("NEWID()");
                entity.Property(e => e.UserId)
                      .HasMaxLength(128)
                      .IsRequired();
                entity.Property(e => e.Title)
                      .HasMaxLength(256);
                entity.Property(e => e.CreatedAt)
                      .HasDefaultValueSql("GETUTCDATE()");
                entity.Property(e => e.LastChatDate)
                      .HasDefaultValueSql("GETUTCDATE()");
            });

            modelBuilder.Entity<Announcement>(entity =>
            {
                entity.ToTable("Announcements");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                    .HasDefaultValueSql("NEWID()");
                entity.Property(e => e.Subject)
                    .HasMaxLength(256)
                    .IsRequired();
                entity.Property(e => e.Content)
                    .IsRequired();
                entity.Property(e => e.CreatedAt)
                    .HasDefaultValueSql("GETUTCDATE()");

                entity.Property(e => e.AttachmentUrls)
                    .HasConversion(
                        v => System.Text.Json.JsonSerializer.Serialize(v, (System.Text.Json.JsonSerializerOptions?)null),
                        v => System.Text.Json.JsonSerializer.Deserialize<List<string>>(v, (System.Text.Json.JsonSerializerOptions?)null) ?? new List<string>()
                        )
                    // No HasColumnType: string maps to nvarchar(max) on SQL Server
                    // and TEXT on SQLite. The explicit T-SQL type broke SQLite schema
                    // generation used by integration tests.
                    .Metadata.SetValueComparer(new Microsoft.EntityFrameworkCore.ChangeTracking.ValueComparer<List<string>>(
                        (c1, c2) => c1!.SequenceEqual(c2!),
                        c => c.Aggregate(0, (a,v) => HashCode.Combine(a, v.GetHashCode())),
                        c => c.ToList()
                    ));
                entity.Property(e => e.Category)
                    .HasMaxLength(100)
                    .IsRequired();

                entity.Property(e => e.Priority)
                    .HasMaxLength(50)
                    .IsRequired();

                entity.Property(e => e.LastModified);

                entity.Property(e => e.CreatedByAdminId)
                    .HasMaxLength(128);

                entity.Property(e => e.CreatedByProgramHeadId)
                    .HasMaxLength(128);

                entity.HasOne(e => e.CreatedByAdmin)
                    .WithMany()
                    .HasForeignKey(e => e.CreatedByAdminId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(e => e.CreatedByProgramHead)
                    .WithMany()
                    .HasForeignKey(e => e.CreatedByProgramHeadId)
                    .OnDelete(DeleteBehavior.Restrict);
                // T-SQL bracket quoting in the predicate only parses on SQL Server;
                // SQLite (used by integration tests) rejects it at schema creation.
                if (Database.ProviderName == "Microsoft.EntityFrameworkCore.SqlServer")
                {
                    entity.ToTable(t => t.HasCheckConstraint(
                        "CK_Announcement_SingleAuthor",
                        "([CreatedByAdminId] IS NOT NULL AND [CreatedByProgramHeadId] IS NULL) OR " +
                        "([CreatedByAdminId] IS NULL AND [CreatedByProgramHeadId] IS NOT NULL)"
                    ));
                }
            });

            modelBuilder.Entity<Notification>(entity =>
            {
                entity.ToTable("Notifications");
                entity.HasKey(e => e.Id);
                // Client-generated Guid — same posture as Firebase UIDs: no DB default.
                entity.Property(e => e.Id)
                      .ValueGeneratedNever();
                entity.Property(e => e.UserId)
                      .HasMaxLength(128)
                      .IsRequired();
                entity.Property(e => e.Type)
                      .HasMaxLength(50)
                      .IsRequired();
                entity.Property(e => e.Title)
                      .HasMaxLength(256)
                      .IsRequired();
                entity.Property(e => e.Body)
                      .HasMaxLength(1000)
                      .IsRequired();
                entity.Property(e => e.TargetType)
                      .HasMaxLength(50)
                      .IsRequired();
                entity.Property(e => e.TargetId)
                      .HasMaxLength(64);
                entity.Property(e => e.IsRead)
                      .HasDefaultValue(false);
                // CreatedAt is stamped in code (DateTime.UtcNow) — no
                // GETUTCDATE() default so the SQLite test schema matches.
                entity.HasIndex(e => new { e.UserId, e.IsRead, e.CreatedAt });
            });

            modelBuilder.Entity<ActivityLog>(entity =>
            {
                entity.ToTable("ActivityLogs");
                entity.HasKey(e => e.Id);
                entity.Property(e => e.Id)
                      .ValueGeneratedOnAdd(); // SQL Server identity
                entity.Property(e => e.Type)
                      .HasMaxLength(30)
                      .IsRequired();
                entity.Property(e => e.Query)
                      .HasMaxLength(500);
                entity.Property(e => e.NormalizedQuery)
                      .HasMaxLength(500);
                entity.Property(e => e.UserId)
                      .HasMaxLength(128);
                // Dashboard windows ("last 30 days") and per-kind rollups.
                entity.HasIndex(e => new { e.Type, e.OccurredAt });
                // Suggestion grouping key.
                entity.HasIndex(e => e.NormalizedQuery);
                // Most-accessed-thesis rollups.
                entity.HasIndex(e => e.ThesisId);
            });
        }

        // TOTP MFA columns shared by all four role tables (User base).
        // RecoveryCodeHashes is a JSON array column — same
        // converter pattern as Announcement.AttachmentUrls above. No explicit
        // HasColumnType, so SQL Server gets nvarchar(max) and SQLite gets TEXT.
        private static void ConfigureTotp<T>(Microsoft.EntityFrameworkCore.Metadata.Builders.EntityTypeBuilder<T> entity)
            where T : User
        {
            entity.Property(e => e.TotpEnabled)
                  .HasDefaultValue(false);
            entity.Property(e => e.TotpSecretEncrypted)
                  .HasMaxLength(512);
            entity.Property(e => e.TotpLastUsedStep)
                  .HasDefaultValue(0L);
            entity.Property(e => e.RecoveryCodeHashes)
                  .HasConversion(
                      v => v == null
                          ? null
                          : System.Text.Json.JsonSerializer.Serialize(v, (System.Text.Json.JsonSerializerOptions?)null),
                      v => string.IsNullOrEmpty(v)
                          ? null
                          : System.Text.Json.JsonSerializer.Deserialize<List<string>>(v, (System.Text.Json.JsonSerializerOptions?)null)
                  )
                  .Metadata.SetValueComparer(new Microsoft.EntityFrameworkCore.ChangeTracking.ValueComparer<List<string>?>(
                      (c1, c2) => (c1 == null && c2 == null) ||
                                  (c1 != null && c2 != null && c1.SequenceEqual(c2)),
                      c => c == null ? 0 : c.Aggregate(0, (a, v) => HashCode.Combine(a, v.GetHashCode())),
                      c => c == null ? null : c.ToList()
                  ));
        }
    }
}
