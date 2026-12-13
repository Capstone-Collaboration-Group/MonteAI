// Auto mapper for conversion of DTOs to Entities
using AutoMapper;
using server.Models.DTOs.Announcement;
using server.Models.DTOs.ChatMessage;
using server.Models.DTOs.ChatSession;
using server.Models.DTOs.PanelistSchedule;
using server.Models.DTOs.ProgramHead;
using server.Models.DTOs.ResearchGroup;
using server.Models.DTOs.Review;
using server.Models.DTOs.Schedule;
using server.Models.DTOs.Student;
using server.Models.DTOs.Submission;
using server.Models.DTOs.Thesis;
using server.Models.DTOs.User;
using server.Models.Entities;

namespace server.Mappings
{
    public class MappingProfile : Profile
    {
        public MappingProfile()
        {
            //Thesis Mappings
            CreateMap<Thesis, ThesisResponseDto>()
                .ForMember(dest => dest.Institute, opt => opt.MapFrom(src =>
                    src.ResearchGroup != null && src.ResearchGroup.Leader != null
                        ? src.ResearchGroup.Leader.Institute
                        : null))
                // Authors = the research group's members (ResearchGroup.Students),
                // leader first, deduped by Id, then alphabetical. Empty for
                // admin-archived/legacy theses without a group. Shared with the
                // citation metadata resolver so vectors cite the same names.
                // NOTE: this mapping is deliberately NOT affected by
                // Thesis.AuthorsWithheld — the catalog and the PDF keep showing
                // the names; only the AI/vector surfaces (resolver, Pinecone,
                // prompts) withhold them. AuthorsWithheld itself maps by
                // convention to ThesisResponseDto.AuthorsWithheld.
                .ForMember(dest => dest.Authors, opt => opt.MapFrom(src =>
                    server.Services.Theses.ThesisAuthorNames.FromResearchGroup(src.ResearchGroup)))
                // datetime2 columns come back from EF with Kind=Unspecified, so
                // System.Text.Json serialized them without an offset and browsers
                // parsed them as local time (timeline ~8h off). These five are
                // written with DateTime.UtcNow — tag them Utc to emit the "Z".
                // ScheduledAt is excluded: it is a Manila wall-clock built from
                // the schedule's Date + StartTime, not a UTC instant.
                .ForMember(dest => dest.SubmittedAt, opt => opt.MapFrom(src => AsUtc(src.SubmittedAt)))
                .ForMember(dest => dest.ReviewedAt, opt => opt.MapFrom(src => AsUtc(src.ReviewedAt)))
                .ForMember(dest => dest.ApprovedAt, opt => opt.MapFrom(src => AsUtc(src.ApprovedAt)))
                .ForMember(dest => dest.RejectedAt, opt => opt.MapFrom(src => AsUtc(src.RejectedAt)))
                .ForMember(dest => dest.IndexedAt, opt => opt.MapFrom(src => AsUtc(src.IndexedAt)))
                .ForMember(dest => dest.UpdatedAt, opt => opt.MapFrom(src => AsUtc(src.UpdatedAt)));
            CreateMap<SubmitThesisDto, Thesis>();
            CreateMap<UpdateThesisDto, Thesis>();
            CreateMap<UpdateThesisStatusDto, Thesis>();

            //ThesisVersion Mappings
            CreateMap<ThesisVersion, ThesisVersionResponseDto>();
            CreateMap<CreateThesisVersionDto, ThesisVersion>()
                .ForMember(dest => dest.VersionNumber, opt => opt.Ignore())
                .ForMember(dest => dest.UploadedById, opt => opt.Ignore())
                .ForMember(dest => dest.UploadedAt, opt => opt.Ignore());
            CreateMap<UpdateThesisVersionDto, ThesisVersion>()
                .ForAllMembers(opt => opt.Condition((src, dest, srcMember) => srcMember != null));


            //User Mappings
            CreateMap<Student, UserResponseDto>();
            CreateMap<Student, StudentResponseDto>();
            CreateMap<Faculty, UserResponseDto>();
            CreateMap<Admin, UserResponseDto>();
            CreateMap<ProgramHead, UserResponseDto>();

            foreach(var type in new[] {typeof(Student), typeof(Faculty), typeof(ProgramHead), typeof(Admin) })
                CreateMap(type, typeof(UserResponseDto));

            CreateMap<RegisterUserDto, Faculty>();
            CreateMap<RegisterUserDto, Admin>();
            CreateMap<RegisterUserDto, ProgramHead>();
            CreateMap<RegisterUserDto, Student>()
                .ForMember(dest => dest.Section, opt => opt.MapFrom(src =>
                    string.IsNullOrEmpty(src.Section) ? default : src.Section[0]));

            // ── UpdateUserDto → Entities (for partial updates) ────
            CreateMap<UpdateUserDto, Student>()
                .ForAllMembers(opt => opt.Condition((src, dest, srcMember) => srcMember != null));
            CreateMap<UpdateUserDto, Faculty>()
                .ForAllMembers(opt => opt.Condition((src, dest, srcMember) => srcMember != null));
            CreateMap<UpdateUserDto, Admin>()
                .ForAllMembers(opt => opt.Condition((src, dest, srcMember) => srcMember != null));
            CreateMap<UpdateUserDto, ProgramHead>()
                .ForAllMembers(opt => opt.Condition((src, dest, srcMember) => srcMember != null));

            CreateMap<UpdateProgramHeadDto, ProgramHead>();
 

            // ChatSession
            CreateMap<ChatSession, ChatSessionResponseDto>();
            CreateMap<CreateChatSessionDto, ChatSession>();
            CreateMap<UpdateChatSessionDto, ChatSession>();

            // ChatMessage
            // Sources (structured citations) are stored as JSON on the entity;
            // deserialize them when projecting back to the response DTO so a
            // reloaded session still renders its citation panel.
            CreateMap<ChatMessage, ChatMessageResponseDto>()
                .ForMember(dest => dest.Sources, opt => opt.MapFrom(src => DeserializeSources(src.SourcesJson)));
            CreateMap<CreateChatMessageDto, ChatMessage>()
                .ForMember(dest => dest.SourcesJson, opt => opt.Ignore())
                .ForMember(dest => dest.ReplyStatus, opt => opt.Ignore())
                .ForMember(dest => dest.Action, opt => opt.Ignore());

            //  PanelistSchedule
            CreateMap<PanelistSchedule, PanelistScheduleResponseDto>()
                .ForMember(dest => dest.PanelistName, opt => opt.Ignore()); // filled by the service layer
            CreateMap<CreatePanelistScheduleDto, PanelistSchedule>(); // Will be deprecated soon
            CreateMap<CreatePanelistEntryDto, PanelistSchedule>()
                .ForMember(dest => dest.PanelistType, opt => opt.MapFrom(src => ParsePanelistType(src.PanelistType)));

            // Day-level panel: same entry shape, different row type.
            CreateMap<CreatePanelistEntryDto, DailyPanel>()
                .ForMember(dest => dest.PanelistType, opt => opt.MapFrom(src => ParsePanelistType(src.PanelistType)));
            CreateMap<UpdatePanelistScheduleDto, PanelistSchedule>()
                .ForAllMembers(opt => opt.Condition((src, dest, srcMember) => srcMember != null));

            // ResearchGroup
            CreateMap<ResearchGroup, ResearchGroupResponseDto>()
                .ForMember(dest => dest.Institute, opt => opt.MapFrom(src =>
                    src.Leader != null ? (src.Leader.Institute ?? string.Empty) : string.Empty))
                .ForMember(dest => dest.LeaderName, opt => opt.MapFrom(src =>
                    src.Leader != null ? server.Services.Theses.ThesisAuthorNames.FormatPersonName(src.Leader) : string.Empty))
                .ForMember(dest => dest.Members, opt => opt.MapFrom(src => src.Students));
            CreateMap<Student, ResearchGroupMemberDto>()
                .ForMember(dest => dest.Name, opt => opt.MapFrom(src =>
                    string.Join(" ", new[]
                    {
                        src.FirstName,
                        src.MiddleInitial == null ? "" : src.MiddleInitial.ToString(),
                        src.LastName,
                        src.Suffix
                    }.Where(value => !string.IsNullOrWhiteSpace(value)))));
            CreateMap<CreateResearchGroupDto, ResearchGroup>();
            CreateMap<UpdateResearchGroupDto, ResearchGroup>();

            // Review
            CreateMap<Review, ReviewResponseDto>();
            CreateMap<CreateReviewDto, Review>();
            CreateMap<UpdateReviewDto, Review>();

            // Schedule
            CreateMap<Schedule, ScheduleResponseDto>()
                // Resolved by ScheduleService (one batched lookup per request),
                // not by AutoMapper: Schedule has no Thesis navigation.
                .ForMember(dest => dest.ThesisId, opt => opt.Ignore());
            CreateMap<CreateScheduleDto, Schedule>()
                .ForMember(dest => dest.Panelists, opt => opt.Ignore());

            CreateMap<UpdateScheduleDto, Schedule>()
                .ForMember(dest => dest.Panelists, opt => opt.Ignore())
                .ForAllMembers(opt => opt.Condition((src, dest, srcMember) => srcMember != null));

            // Submission
            CreateMap<Submission, SubmissionResponseDto>()
                .ForMember(dest => dest.StudentName, opt => opt.MapFrom(src =>
                $"{src.Student.FirstName} {src.Student.MiddleInitial}. {src.Student.LastName}".Trim()));
            CreateMap<CreateSubmissionDto, Submission>();
            CreateMap<UpdateSubmissionDto, Submission>();

            // Announcement
            CreateMap<Announcement, AnnouncementResponseDto>()
                   .ForMember(dest => dest.Author, opt => opt.MapFrom(src => ResolveAnnouncementAuthor(src)))
                   .ForMember(dest => dest.Institute, opt => opt.MapFrom(src =>
                    src.CreatedByProgramHead != null
                        ? src.CreatedByProgramHead.Institute
                        : "All"))
                   .ForMember(dest => dest.CreatedAt, opt => opt.MapFrom(src =>
                    src.CreatedAt.HasValue
                        ? DateTime.SpecifyKind(src.CreatedAt.Value, DateTimeKind.Utc)
                        : (DateTime?)null))
                   .ForMember(dest => dest.LastModified, opt => opt.MapFrom(src =>
                    src.LastModified.HasValue
                        ? DateTime.SpecifyKind(src.LastModified.Value, DateTimeKind.Utc)
                        : (DateTime?)null));
            CreateMap<CreateAnnouncementDto, Announcement>();
            CreateMap<UpdateAnnouncementDto, Announcement>();
 
        }

        // Restores DateTimeKind on datetime2 values EF hands back as
        // Unspecified, so System.Text.Json emits the "Z" clients need to
        // parse an instant (see the Thesis map above).
        private static DateTime AsUtc(DateTime value)
            => DateTime.SpecifyKind(value, DateTimeKind.Utc);

        private static DateTime? AsUtc(DateTime? value)
            => value.HasValue
                ? DateTime.SpecifyKind(value.Value, DateTimeKind.Utc)
                : null;

        // Accepts the wire formats the frontends send ("Faculty"/"ProgramHead"/"Admin"
        // and the lowercase pool values "faculty"/"program-head"/"admin"). Anything
        // unrecognized falls back to Faculty, mirroring the UI's own fallback.
        private static PanelistType ParsePanelistType(string? value)
            => value?.Trim().ToLowerInvariant() switch
            {
                "programhead" or "program-head" => PanelistType.ProgramHead,
                "admin" => PanelistType.Admin,
                "panelist" => PanelistType.Panelist,
                "guest" => PanelistType.Guest,
                _ => PanelistType.Faculty,
            };

        /// <summary>Deserializes the SourcesJson Firestore field into citation DTOs (null when absent/invalid).</summary>
        private static List<ChatSourceDto>? DeserializeSources(string? sourcesJson)
        {
            if (string.IsNullOrWhiteSpace(sourcesJson)) return null;
            try
            {
                return System.Text.Json.JsonSerializer.Deserialize<List<ChatSourceDto>>(
                    sourcesJson, new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));
            }
            catch (System.Text.Json.JsonException)
            {
                return null;
            }
        }

        private static AnnouncementAuthorDto ResolveAnnouncementAuthor(Announcement src)
        {
            if (src.CreatedByAdmin != null)
                return new AnnouncementAuthorDto
                {
                    Id = src.CreatedByAdmin.Id,
                    FullName = $"{src.CreatedByAdmin.FirstName} {src.CreatedByAdmin.LastName}",
                    Role = "Admin"
                };
            if (src.CreatedByProgramHead != null)
                return new AnnouncementAuthorDto
                {
                    Id = src.CreatedByProgramHead.Id,
                    FullName = $"{src.CreatedByProgramHead.FirstName} {src.CreatedByProgramHead.LastName}",
                    Role = "ProgramHead"
                };
            return new AnnouncementAuthorDto { Id = string.Empty, FullName = "Unknown", Role = "Unknown" };
        }

    }
}
