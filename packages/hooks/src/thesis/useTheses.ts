import  { useQuery, useInfiniteQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import type { ThesisService } from "@monteai/api";
import type { SubmitThesisDto, UpdateThesisDto, IngestThesisDto,
    ThesisProgram,
    ThesisCatalogFilter,
    CreateAnnotationDto,
    ResolveAnnotationDto,
 } from "@monteai/types";


export const thesesKeys = { 
    all: ["theses"] as const,
    detail: (id:string) => ["theses", id] as const,

    versions: (thesisId: string) => ["theses", thesisId, "versions"] as const, 

    annotations: (thesisId: string, versionId: string) => 
    ["theses", thesisId, "versions", versionId, "annotations"] as const,
};

// Catalog list. `program` (ICS / IBE / ITE) is forwarded as ?program= so the
// SERVER does the institute filtering; null / undefined = all institutes. The
// query key includes it so switching filters refetches, while mutations still
// invalidate every program variant through the ["theses", ...] prefix.
export function useTheses(thesisService: ThesisService, program?: ThesisProgram | null) {
    const query = useQuery({
        queryKey: [...thesesKeys.all, program ?? "all"],
        queryFn: () => thesisService.getTheses(program ?? undefined),
        select: (data) => (Array.isArray(data) ? data : []),
        // Keep the previous institute's rows on screen while the next
        // program's query loads — the catalog never flashes a full-page
        // skeleton mid-switch, so its filter/search state never unmounts.
        placeholderData: keepPreviousData,
    });

    // Return everything from the query, plus your custom properties
    return {
        ...query,
        theses: query.data ?? [], // Provide a fallback array
        featuredThesis: query.data && query.data.length > 0 ? query.data[0] : null 
        // Note: Change the featuredThesis logic if you rely on a specific flag (e.g., query.data.find(t => t.isFeatured))
    };
}

/** Unlike the recent list, every page is scoped to both catalog filters. */
export function useThesisCatalog(thesisService: ThesisService, filter: ThesisCatalogFilter, enabled = true) {
    return useInfiniteQuery({
        queryKey: [...thesesKeys.all, "catalog", filter.program ?? null, filter.status ?? null],
        queryFn: ({ pageParam, signal }) => thesisService.getCatalogPage(filter, pageParam, signal),
        initialPageParam: 1,
        getNextPageParam: (lastPage, _pages, lastPageParam) => lastPage.hasMore ? lastPageParam + 1 : undefined,
        enabled,
    });
}

export function useThesisCatalogSearch(
    thesisService: ThesisService,
    search: string,
    filter: ThesisCatalogFilter,
    enabled: boolean,
) {
    return useQuery({
        queryKey: [...thesesKeys.all, "catalog-search", filter.program ?? null, filter.status ?? null, search],
        enabled: enabled && !!search,
        queryFn: async ({ signal }) => {
            const exact = await thesisService.searchTheses(search, "exact", filter, signal);
            if (exact.length >= 3) return { theses: exact, usedSemantic: false };

            try {
                const related = await thesisService.searchTheses(search, "semantic", filter, signal);
                const exactIds = new Set(exact.map((thesis) => thesis.id));
                const additional = related.filter((thesis) => !exactIds.has(thesis.id));
                return { theses: [...exact, ...additional].slice(0, 10), usedSemantic: additional.length > 0 };
            } catch (error) {
                if (signal.aborted || exact.length === 0) throw error;
                return {
                    theses: exact,
                    usedSemantic: false,
                    warning: "Closest matches couldn't be loaded. Showing direct matches instead.",
                };
            }
        },
    });
}
// Dashboard aggregates (GET /thesis/counts). Separate from the catalog list so
// the dashboard never has to download rows just to count them — the totals
// cover the whole catalog, not the 10-row page. Lives under the ["theses", …]
// prefix so every thesis mutation already invalidates it.
export function useThesisCounts(thesisService: ThesisService) {
    const query = useQuery({
        queryKey: [...thesesKeys.all, "counts"],
        queryFn: () => thesisService.getThesisCounts(),
    });

    return {
        ...query,
        counts: query.data ?? null,
    };
}
// Pending submissions whose group has no schedule yet (GET /thesis/schedulable)
// — the drag-and-drop scheduling panel's data source. Scheduler-only, so the
// query stays disabled for everyone else. Lives under the ["theses", …] prefix
// so every thesis/schedule mutation invalidates it automatically.
export function useSchedulableTheses(thesisService: ThesisService | undefined, enabled = true) {
    const query = useQuery({
        queryKey: [...thesesKeys.all, "schedulable"],
        queryFn: () => thesisService!.getSchedulableTheses(),
        enabled: enabled && !!thesisService,
    });

    return {
        ...query,
        schedulableGroups: query.data ?? [],
    };
}
export function useSubmitThesis(thesisService: ThesisService) { 
    const queryClient = useQueryClient();
    return useMutation( { 
        mutationFn: ({dto, file}: { dto: SubmitThesisDto; file: File }) => thesisService.submitThesis(dto, file),
        onSuccess: ()  => queryClient.invalidateQueries({ queryKey: thesesKeys.all }),
    });
}
export function useUpdateThesis(thesisService: ThesisService) { 
    const queryClient = useQueryClient();
        return useMutation({
            mutationFn: ({ id, dto}: { id: string; dto: UpdateThesisDto }) => 
                thesisService.updateThesis(id, dto),
            onSuccess: () => queryClient.invalidateQueries({ queryKey: thesesKeys.all }),
        });
}

// Moderation (request revision / reject for Program Heads, plus the
// Admin-only Approved/Indexed transitions). Kept separate from
// useUpdateThesis so catalog action handlers share one invalidation path.
export function useUpdateThesisStatus(thesisService: ThesisService) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ thesisId, status }: { thesisId: string; status: string }) =>
            thesisService.updateThesisStatus(thesisId, status),
        onSuccess: (_data, variables) => {
            queryClient.invalidateQueries({ queryKey: thesesKeys.all });
            queryClient.invalidateQueries({ queryKey: thesesKeys.detail(variables.thesisId) });
        },
    });
}

// Full-CRUD delete (Admin-only server endpoint). Errors rethrow (403/409/500)
// so callers can surface them; on success the thesis is gone entirely, so the
// list and its detail entry are both invalidated.
export function useDeleteThesis(thesisService: ThesisService) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ id }: { id: string }) => thesisService.deleteThesis(id),
        onSuccess: (_data, variables) => {
            queryClient.invalidateQueries({ queryKey: thesesKeys.all });
            queryClient.invalidateQueries({ queryKey: thesesKeys.detail(variables.id) });
        },
    });
}


// Admin-only author-visibility toggle. The server rewrites the metadata
// vector on the same request, so the catalog list/detail invalidation is the
// whole client side of it.
export function useSetAuthorsWithheld(thesisService: ThesisService) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ thesisId, authorsWithheld }: { thesisId: string; authorsWithheld: boolean }) =>
            thesisService.setAuthorsWithheld(thesisId, authorsWithheld),
        onSuccess: (_data, variables) => {
            queryClient.invalidateQueries({ queryKey: thesesKeys.all });
            queryClient.invalidateQueries({ queryKey: thesesKeys.detail(variables.thesisId) });
        },
    });
}


export function useIngestThesis(thesisService: ThesisService) { 
    const queryClient = useQueryClient();
    return useMutation({ 
        mutationFn: (dto: IngestThesisDto) => thesisService.ingestThesis(dto),
        onSuccess: (_data, variables) => { 
            queryClient.invalidateQueries({ queryKey: thesesKeys.all });
            queryClient.invalidateQueries({ queryKey: thesesKeys.detail(variables.thesisId) });
        },
    });
}
export function useGetDownloadUrl(thesisService: ThesisService)  {
    return useMutation({
        mutationFn: (thesisId: string) => 
            thesisService.getDownloadUrl(thesisId),
    });
}

export function useThesisVersions(thesisService: ThesisService, thesisId: string)  { 
    const query = useQuery({ 
        queryKey: thesesKeys.versions(thesisId),
        queryFn: () => thesisService.getVersions(thesisId),
        enabled: !!thesisId,
        select: (data) => (Array.isArray(data) ? data : []),
    });
    return { 
        ...query,
        versions: query.data ?? [],
        latestVersion: query.data?.[query.data.length - 1] ?? null,
    };
}

// Deletes ONE version (latest-only). Errors rethrow (server 400/403 messages)
// so callers can surface them; on success the thesis itself may be gone
// (last-version cascade), so both list and detail are invalidated.
export function useDeleteThesisVersion(thesisService: ThesisService) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ thesisId, versionId }: { thesisId: string; versionId: string }) =>
            thesisService.deleteThesisVersion(thesisId, versionId),
        onSuccess: (_data, variables) => {
            queryClient.invalidateQueries({ queryKey: thesesKeys.all });
            queryClient.invalidateQueries({ queryKey: thesesKeys.detail(variables.thesisId) });
            queryClient.invalidateQueries({ queryKey: thesesKeys.versions(variables.thesisId) });
        },
    });
}

export function useAnnotations(
    thesisService: ThesisService,
    thesisId: string,
    versionId: string
) { 
    const query = useQuery({ 
        queryKey: thesesKeys.annotations(thesisId, versionId),
        queryFn: () => thesisService.getAnnotations(thesisId, versionId),
        enabled: !!thesisId && !!versionId, 
        select: (data) => (Array.isArray(data) ? data : []),
    });

    return { 
        ...query,
        annotations: query.data ?? [],
        unresolvedCount: query.data?.filter((a) => !a.isResolved).length ?? 0,
        resolvedCount: query.data?.filter((a) => a.isResolved).length ?? 0,
    };
}

export function useCreateAnnotation(thesisService: ThesisService) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      thesisId,
      dto,
    }: {
      thesisId: string;
      dto: CreateAnnotationDto;
    }) => thesisService.createAnnotation(thesisId, dto),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: thesesKeys.annotations(variables.thesisId, variables.dto.thesisVersionId),
      });
    },
  });
}


export function useResolveAnnotation(thesisService: ThesisService) { 
    const queryClient = useQueryClient();

    return useMutation({ 
        mutationFn: ({ 
            thesisId, 
            annotationId,
            dto,
        }: { 
            thesisId: string;
            versionId: string;
            annotationId: string;
            dto: ResolveAnnotationDto;
        }) => thesisService.resolveAnnotation(thesisId, annotationId, dto),
        onSuccess: (_data, variables) => { 
            queryClient.invalidateQueries({
                queryKey: thesesKeys.annotations(variables.thesisId, variables.versionId),
            });
        },
    });
}

export function useDeleteAnnotation(thesisService: ThesisService) { 
    const queryClient = useQueryClient();

    return useMutation({ 
        mutationFn: ({ 
            thesisId,
            annotationId,
        }: { 
            thesisId: string;
            annotationId: string;
        }) => thesisService.deleteAnnotation(thesisId, annotationId),
        onSuccess: (_data, variables) => { 
            queryClient.invalidateQueries({ 
                queryKey: ["theses", variables.thesisId],
            });
        },
    });
}

export function useGenerateProceedings(thesisService: ThesisService) { 
    return useMutation({ 
        mutationFn: (thesisId: string) => thesisService.generateProceedings(thesisId), 
        onSuccess: (blob, thesisId) => { 
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `proceedings-${thesisId}.pdf`;
            a.click();
            URL.revokeObjectURL(url);
        },
    });
}

// fetching thesis timeline
export function useThesis(thesisService: ThesisService, thesisId: string) { 
    const query = useQuery({ 
        queryKey: thesesKeys.detail(thesisId),
        queryFn: () => thesisService.getThesis(thesisId),
        enabled: !!thesisId,
    });

    return {
        ...query,
        thesis: query.data ?? null,
    };
}

// The signed-in user's own thesis (GET /thesis/my) — students get their
// group's manuscript, faculty the one they uploaded; data is null when the
// server answers 404 ("not submitted yet"). Pass enabled=false for profiles
// that can't submit so no request is made.
export function useMyThesis(thesisService: ThesisService, enabled = true) {
    const query = useQuery({
        queryKey: [...thesesKeys.all, "my"],
        queryFn: () => thesisService.getMyThesis(),
        enabled,
    });

    return {
        ...query,
        thesis: query.data ?? null,
    };
}


// useTheses.ts
export function useVersionFileUrl(thesisService: ThesisService, versionId: string) {
    const query = useQuery({
        queryKey: ["thesis-version-url", versionId],
        queryFn: () => {
            return thesisService.getVersionFile(versionId);
        },
        enabled: !!versionId,
        staleTime: 10 * 60 * 1000,
    });
    return { ...query, fileUrl: query.data?.url ?? null };
}
