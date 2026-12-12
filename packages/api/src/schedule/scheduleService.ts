import { type AxiosInstance } from "axios";
import type { 
    CreateScheduleDto, 
    UpdateScheduleDto,
    UpdateScheduleTimesDto,
    ScheduleResponseDto,
    DailyPanelResponseDto,
    UpsertDailyPanelDto
} from "@monteai/types";
import type { ScheduleService } from "./types";
import { handle404 } from "@monteai/utils";

export class LiveScheduleService implements ScheduleService { 
    private readonly client: AxiosInstance;
    constructor (client: AxiosInstance) {
        this.client = client;
    }

    async getSchedules(): Promise<ScheduleResponseDto[] | []> {
        try { 
            const { data } = await this.client.get<ScheduleResponseDto[] | []>(`/schedule`);
            return data;
        } catch (err) { 
            return handle404(err, [])
        }
    }
    async getScheduleById(scheduleId: string): Promise<ScheduleResponseDto | null> {
        try { 
            const { data } = await this.client.get<ScheduleResponseDto | null>(`/schedule/${scheduleId}`);
            return data;
        } catch (err) { 
            return handle404(err, null);
        }
    }
    async createSchedule(dto: CreateScheduleDto): Promise<boolean> {
        const { data } = await this.client.post<boolean>(`/schedule/create`, dto);
        return data;
    }
    async updateSchedule(scheduleId: string, dto: UpdateScheduleDto): Promise<boolean> {
        try { 
            const { data } = await this.client.patch<boolean>(`/schedule/update/${scheduleId}`, dto);
            return data;
        } catch (err) { 
            return handle404(err, false);
        }
    }
    async updateScheduleTimes(scheduleId: string, dto: UpdateScheduleTimesDto): Promise<boolean> {
        try { 
            const { data } = await this.client.patch<boolean>(`/schedule/update-times/${scheduleId}`, dto);
            return data;
        } catch (err) { 
            return handle404(err, false);
        }
    }
    async deleteSchedule(scheduleId: string): Promise<boolean> {
        try { 
            const { data } = await this.client.delete<boolean>(`/schedule/delete/${scheduleId}`);
            return data;
        } catch (err) { 
            return handle404(err, false);
        }
    }

    async getDailyPanel(date: string): Promise<DailyPanelResponseDto | null> {
        try {
            const { data } = await this.client.get<DailyPanelResponseDto | null>(
                `/schedule/daily-panel`,
                { params: { date } },
            );
            return data ?? null;
        } catch (err) {
            // The server answers 400 only when the date param is missing —
            // treat any failure as "no panel saved" so the rail keeps working.
            return handle404(err, null);
        }
    }

    async upsertDailyPanel(dto: UpsertDailyPanelDto): Promise<boolean> {
        const { data } = await this.client.put<{ message?: string } | boolean>(
            `/schedule/daily-panel`,
            dto,
        );
        // The endpoint acks `{ message }` on success and throws on conflict.
        return data === true || typeof data === "object";
    }

    async deleteDailyPanel(date: string): Promise<boolean> {
        try {
            const { data } = await this.client.delete<{ message?: string } | boolean>(
                `/schedule/daily-panel/${date}`,
            );
            return data === true || typeof data === "object";
        } catch (err) {
            return handle404(err, false);
        }
    }
}