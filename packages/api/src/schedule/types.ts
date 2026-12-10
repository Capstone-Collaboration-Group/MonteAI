import type { 
    CreateScheduleDto, 
    UpdateScheduleDto,
    UpdateScheduleTimesDto,
    ScheduleResponseDto,
    DailyPanelResponseDto,
    UpsertDailyPanelDto
} from "@monteai/types";

export interface ScheduleService { 
    getSchedules(): Promise<ScheduleResponseDto[] | []>;
    getScheduleById(scheduleId: string): Promise<ScheduleResponseDto | null>;
    createSchedule(dto: CreateScheduleDto): Promise<boolean>;
    updateSchedule(scheduleId: string, dto: UpdateScheduleDto): Promise<boolean>;
    updateScheduleTimes(scheduleId: string, dto: UpdateScheduleTimesDto): Promise<boolean>;
    deleteSchedule(scheduleId: string): Promise<boolean>;
    /** Day panel saved for a date (yyyy-mm-dd); null when none exists. */
    getDailyPanel(date: string): Promise<DailyPanelResponseDto | null>;
    /** Saves the date's panel and pushes it onto that day's booked defenses. */
    upsertDailyPanel(dto: UpsertDailyPanelDto): Promise<boolean>;
    /** Drops the date's default only — booked defenses keep their panel. */
    deleteDailyPanel(date: string): Promise<boolean>;
}