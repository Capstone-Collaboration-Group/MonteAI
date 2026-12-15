import type { 
    SubmitThesisDto,
    UpdateThesisDto,
    ThesisResponseDto,
    ThesisCountsDto,
    ThesisCatalogFilter,
    ThesisCatalogPageDto,
    IngestThesisDto,
    IngestThesisResponseDto,
    AnnotationResponseDto,
    CreateAnnotationDto,
    ResolveAnnotationDto,
    ThesisVersion,
    ThesisProgram,
    SchedulableThesisDto
} from "@monteai/types";
export interface ThesisService { 
    submitThesis(dto: SubmitThesisDto, file: File): Promise<ThesisResponseDto>;
    /**
     * Metadata-only ingestion: the server upserts one metadata vector per
     * thesis (title/authors/year/abstract) synchronously. "Indexed" |
     * "Failed".
     */
    ingestThesis(dto: IngestThesisDto): Promise<IngestThesisResponseDto>;
    getDownloadUrl(thesisId: string): Promise<{url: string} | null>
    getThesis(thesisId: string): Promise<ThesisResponseDto | null>;
    /** The caller's own group thesis (GET /thesis/my); null/404 = not submitted yet. */
    getMyThesis(): Promise<ThesisResponseDto | null>;
    /**
     * Pending submissions whose research group has no schedule yet
     * (GET /thesis/schedulable) — "For Revision" rows are excluded.
     * Admin/ProgramHead only — feeds the drag-and-drop scheduling panel.
     */
    getSchedulableTheses(): Promise<SchedulableThesisDto[]>;
    /** @param program Optional academic-program filter (ICS / IBE / ITE); omitted/unknown returns unfiltered. */
    getTheses(program?: ThesisProgram): Promise<ThesisResponseDto[]>;
    /** Filters the visible catalog before fetching the requested page. */
    getCatalogPage(filter: ThesisCatalogFilter, page: number, signal?: AbortSignal): Promise<ThesisCatalogPageDto>;
    /**
     * Dashboard aggregates (GET /thesis/counts) — total / awaiting review /
     * approved or scheduled / indexed, computed over the whole catalog.
     */
    getThesisCounts(): Promise<ThesisCountsDto>;
    /** Searches the catalog with a fast SQL title/author match or Pinecone similarity. */
    searchTheses(query: string, mode: "exact" | "semantic", filter?: ThesisCatalogFilter, signal?: AbortSignal): Promise<ThesisResponseDto[]>;
    updateThesis(thesisId: string, dto: UpdateThesisDto): Promise<boolean>;
    updateThesisStatus(thesisId: string, status: string): Promise<boolean>;
    deleteThesis(thesisId: string): Promise<boolean>;
    /**
     * Admin author-visibility toggle (PUT /thesis/{id}/authors-visibility).
     * Turning it on strips the names from MonteAI + Pinecone on the same
     * request; turning it off re-attaches them. Catalog/PDF unaffected.
     */
    setAuthorsWithheld(thesisId: string, authorsWithheld: boolean): Promise<boolean>;

    // Annotations 
    getAnnotations(thesisId: string, versionId: string): Promise<AnnotationResponseDto[]>;
    createAnnotation(thesisId: string, dto: CreateAnnotationDto): Promise<boolean>;
    resolveAnnotation(thesisId: string, annotationId: string, dto: ResolveAnnotationDto): Promise<boolean>;
    deleteAnnotation(thesisId: string, annotationId: string): Promise<boolean>;

    // versions
    getVersions(thesisId: string): Promise<ThesisVersion[]>;
    getVersionFile(versionId: string): Promise<{ url: string } | null>;
    /** @param abstractText Optional revised abstract stored with this version. */
    createThesisVersion(thesisId: string, file: File, changeNote?: string, abstractText?: string): Promise<boolean>;
    /**
     * Deletes ONE version — latest-only (server rejects non-latest with 400).
     * Deleting the final version cascades into deleting the whole thesis.
     */
    deleteThesisVersion(thesisId: string, versionId: string): Promise<boolean>;
    
    // Proceedings
    generateProceedings(thesisId: string): Promise<Blob>;
}
