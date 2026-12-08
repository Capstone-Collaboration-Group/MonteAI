import { type AxiosInstance } from "axios";
import {
    type FacultyResponseDto,
    type CreateFacultyDto,
    type UpdateFacultyDto,
} from "@monteai/types";
import { handle404 } from "@monteai/utils";

import { LiveAccountService } from "../account/accountService";
import type { FacultyService } from "./types";

export class LiveFacultyService implements FacultyService {
    private readonly client: AxiosInstance;
    constructor(client: AxiosInstance) {
        this.client = client;
    }

    async getFaculties(): Promise<FacultyResponseDto[] | []> {
        try {
            const { data } = await this.client.get<FacultyResponseDto[]>(`faculty`);
            return data;
        } catch (err) {
            return handle404(err, []);
        }
    }

    async getFaculty(facultyId: string): Promise<FacultyResponseDto | null> {
        try {
            const { data } = await this.client.get<FacultyResponseDto>(`faculty/${facultyId}`);
            return data;
        } catch (err) {
            return handle404(err, null);
        }
    }

    async createFaculty(dto: CreateFacultyDto): Promise<FacultyResponseDto> {
        const account = await new LiveAccountService(this.client).createAccount({ ...dto, role: "Faculty" });
        return {
            ...account,
            institute: account.institute ?? dto.institute,
            middleInitial: account.middleInitial ?? undefined,
            suffix: account.suffix ?? undefined,
            isActive: account.isActive ?? undefined,
        };
    }

    async updateFaculty(facultyId: string, dto: UpdateFacultyDto): Promise<boolean> {
        try {
            const { data } = await this.client.patch<{ result: boolean }>(
                `faculty/update/${encodeURIComponent(facultyId)}`, dto,
            );
            return data.result;
        } catch (err) {
            return handle404(err, false);
        }
    }

    async deleteFaculty(facultyId: string): Promise<boolean> {
        try {
            const { data } = await this.client.delete<{ result: boolean }>(
                `faculty/delete/${encodeURIComponent(facultyId)}`,
                { timeout: 60_000 },
            );
            return data.result;
        } catch (err) {
            return handle404(err, false);
        }
    }
}
