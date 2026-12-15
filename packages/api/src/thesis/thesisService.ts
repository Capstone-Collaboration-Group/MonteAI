import { type AxiosInstance } from "axios";
import type {
    SubmitThesisDto,
    ThesisResponseDto,
    ThesisCountsDto,
    ThesisCatalogFilter,
    ThesisCatalogPageDto,
    UpdateThesisDto,
    IngestThesisDto,
    IngestThesisResponseDto,
    AnnotationResponseDto,
    CreateAnnotationDto,
    ResolveAnnotationDto,
    ThesisVersion,
    ThesisProgram,
    SchedulableThesisDto
} from "@monteai/types";
import { handle404 } from "@monteai/utils"

import type { ThesisService } from "./types";


export class LiveThesisService implements ThesisService {
    private readonly client: AxiosInstance
    constructor(client: AxiosInstance) {
        this.client = client;
     }
    // async getThesis
    async getThesis(thesisId: string): Promise<ThesisResponseDto | null> {
        try {
            const { data } = await this.client.get<ThesisResponseDto>(`/thesis/${thesisId}`);
            return data;
        } catch (err) {
            return handle404(err, null);
        }
    }
    // The signed-in user's own group thesis — 404 means "not submitted yet".
    async getMyThesis(): Promise<ThesisResponseDto | null> {
        try {
            const { data } = await this.client.get<ThesisResponseDto>(`/thesis/my`);
            return data;
        } catch (err) {
            return handle404(err, null);
        }
    }
    // Pending submissions whose research group has no schedule yet
    // (GET /thesis/schedulable) — the drag-and-drop scheduling panel's data
    // source. 403/404 → [].
    async getSchedulableTheses(): Promise<SchedulableThesisDto[]> {
        try {
            const { data } = await this.client.get<SchedulableThesisDto[]>(`/thesis/schedulable`);
            return data;
        } catch (err) {
            return handle404(err, []);
        }
    }
    // async getTheses
    async getTheses(program?: ThesisProgram): Promise<ThesisResponseDto[] | []> {
        try {
            const { data } = await this.client.get<ThesisResponseDto[]>(`/thesis`, {
                params: program ? { program } : undefined,
            });
            return data;
        } catch (err) {
            return handle404(err, []);
        }
    }
    async getCatalogPage(filter: ThesisCatalogFilter, page: number, signal?: AbortSignal): Promise<ThesisCatalogPageDto> {
        const { data } = await this.client.get<ThesisCatalogPageDto>(`/thesis/catalog`, {
            params: { ...filter, page },
            signal,
        });
        return data;
    }
    // Dashboard aggregates — the server runs one grouped query, so this never
    // downloads the catalog just to count it. Errors rethrow (no silent zeros:
    // a failed count must be visible, not rendered as 0).
    async getThesisCounts(): Promise<ThesisCountsDto> {
        const { data } = await this.client.get<ThesisCountsDto>(`/thesis/counts`);
        return data;
    }
    async searchTheses(query: string, mode: "exact" | "semantic", filter?: ThesisCatalogFilter, signal?: AbortSignal): Promise<ThesisResponseDto[]> {
        const { data } = await this.client.get<ThesisResponseDto[]>(`/thesis/search`, {
            params: { q: query, mode, ...filter },
            signal,
        });
        return data;
    }
    // async submitThesis
    async submitThesis(dto: SubmitThesisDto, file: File): Promise<ThesisResponseDto> {
        const formData = new FormData();

        formData.append("File", file);
        formData.append("Title", dto.title);
        formData.append("Abstract", dto.abstract);
        formData.append("FilePath", dto.filePath ?? "");
        formData.append("UploadedById", dto.uploadedById);

        // Admin archival metadata — one author per line so names containing
        // commas survive the round trip (the server splits on \n).
        if (dto.authors?.length) {
            formData.append("Authors", dto.authors.join("\n"));
        }
        if (dto.publicationYear) {
            formData.append("PublicationYear", dto.publicationYear);
        }
        // Author-name withholding (consent). Sent explicitly as "true"/"false"
        // so a student can also WITHDRAW an earlier request on a resubmission,
        // not just add one.
        formData.append("AuthorsWithheld", String(dto.authorsWithheld ?? false));

        const { data } = await this.client.post<ThesisResponseDto>(`/thesis/submit`, formData, {
            // The client defaults to application/json, which would make axios
            // serialize the FormData as JSON instead of multipart. null removes
            // the header so the browser/RN layer sets the boundary itself.
            headers: { "Content-Type": null },
            // A ≤25 MB upload can easily exceed the client's default timeout.
            timeout: 120000,
        });
        return data;
    }
    // Metadata-only ingestion: one synchronous upsert of the thesis's
    // metadata vector (title/authors/year/abstract) on the server.
    async ingestThesis(dto: IngestThesisDto): Promise<IngestThesisResponseDto> {
        const { data } = await this.client.post<IngestThesisResponseDto>(
            `/thesis/ingest`,
            dto,
        );
        return data;
    }
    async getDownloadUrl(thesisId: string): Promise<{ url: string } | null> {
        try {
            const { data } = await this.client.get<{ url: string }>(`/thesis/${thesisId}/download-url`);

            return data;
        } catch (err) {
            return handle404(err, null);
        }
    }

    // async updateThesis
    async updateThesis(thesisId: string, dto: UpdateThesisDto): Promise<boolean> {
        try {
            const { data } = await this.client.put<boolean>(`/thesis/update/details/${thesisId}`, dto);
            return data;
        } catch (err) {
            return handle404(err, false);
        }
    }
    // async updateThesisStatus
    async updateThesisStatus(thesisId: string, status: string): Promise<boolean> {
        try {
            const { data } = await this.client.patch<boolean>(`/thesis/update/status/${thesisId}`, { status },);
            return data;
        } catch (err) {
            return handle404(err, false);
        }

    }

    // async deleteThesis 
    async deleteThesis(thesisId: string): Promise<boolean> {
        try {
            const { data } = await this.client.delete<boolean>(`/thesis/delete/${thesisId}`);
            return data;
        } catch (err) {
            return handle404(err, false);
        }
    }

    // Admin author-visibility toggle (PUT /thesis/{id}/authors-visibility).
    // Rewrites the metadata vector server-side, so no separate reindex call.
    async setAuthorsWithheld(thesisId: string, authorsWithheld: boolean): Promise<boolean> {
        try {
            await this.client.put(`/thesis/${thesisId}/authors-visibility`, { authorsWithheld });
            return true;
        } catch (err) {
            return handle404(err, false);
        }
    }

    // Annotations 
    async getAnnotations(thesisId: string, versionId: string): Promise<AnnotationResponseDto[] | []> {
        try {
            const { data } = await this.client.get<AnnotationResponseDto[]>(`/thesis/${thesisId}/versions/${versionId}/annotations`)
            return data;
        } catch (err) {
            return handle404(err, []);
        }

    }

    async createAnnotation(thesisId: string, dto: CreateAnnotationDto): Promise<boolean> {
        try {
            const { data } = await this.client.post<boolean>(`/thesis/${thesisId}/annotations`, dto);
            return data;
        } catch (err) {
            return handle404(err, false);
        }
    }

    async resolveAnnotation(thesisId: string, annotationId: string, dto: ResolveAnnotationDto): Promise<boolean> {
        try {
            const { data } = await this.client.patch<boolean>(`/thesis/${thesisId}/annotations/${annotationId}/resolve`, dto)
            return data;
        } catch (err) {
            return handle404(err, false);
        }
    }

    async deleteAnnotation(thesisId: string, annotationId: string): Promise<boolean> {
        try {
            const { data } = await this.client.delete<boolean>(`/thesis/${thesisId}/annotations/${annotationId}`);
            return data;
        } catch (err) {
            return handle404(err, false);
        }
    }
    // Versions
    async getVersions(thesisId: string): Promise<ThesisVersion[] | []> {
    try {
        const { data } = await this.client.get<{ success: boolean; result: ThesisVersion[] }>(
            `/thesis/${thesisId}/versions/`
        );
        return data.result ?? [];
    } catch (err) {
        return handle404(err, []);
    }
}
    async getVersionFile(versionId: string): Promise<{ url: string } | null> {
        try {
            const { data } = await this.client.get<{ url: string }>(
                `/thesis/versions/${versionId}/download-url`
            );
            return data;
        } catch (err) {
            return handle404(err, null);
        }
    }

    async createThesisVersion(
        thesisId: string,
        file: File,
        changeNote?: string,
        abstractText?: string,
    ): Promise<boolean> {
        const formData = new FormData();

        formData.append("File", file);

        if (changeNote) {
        formData.append("ChangeNote", changeNote);
        }

        if (abstractText) {
        formData.append("Abstract", abstractText);
        }

        formData.append("ThesisId", thesisId);

        try {
        await this.client.post(
            `/thesis/${thesisId}/versions`,
            formData,
            {
                // Same fix as submitThesis: drop the client's default
                // application/json header so the request goes out as real
                // multipart/form-data (otherwise the server's
                // [Consumes("multipart/form-data")] rejects it with 415).
                headers: { "Content-Type": null },
                timeout: 120000,
            }
        );

        return true;
        } catch (err) {
        return handle404(err, false);
    }
}

    // Deletes a single version (latest-only). Non-404 failures (400 latest-only
    // rule, 403 not-leader) rethrow so callers can surface the server message.
    async deleteThesisVersion(thesisId: string, versionId: string): Promise<boolean> {
        try {
            const { data } = await this.client.delete<{ message?: string }>(
                `/thesis/${thesisId}/versions/${versionId}`
            );
            return data != null;
        } catch (err) {
            return handle404(err, false);
        }
    }

    // Proceedings 
    async generateProceedings(thesisId: string): Promise<Blob> {
        const { data } = await this.client.post<Blob>(`/thesis/${thesisId}/proceedings`, {}, { responseType: "blob" })
        return data
    }
}
