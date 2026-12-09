import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { AnnotationService } from "@monteai/api";
import type {
    AnnotationResponseDto,
    CreateAnnotationDto,
    ResolveAnnotationDto,
    UpdateAnnotationDto,
} from "@monteai/types";

/**
 * Realtime subscription to the Firestore-backed annotations of a thesis version.
 * Fires the Firestore onSnapshot listener, so every open viewer updates as soon
 * as someone else adds / resolves / deletes an annotation.
 */
export function useAnnotationsLive(
    service: AnnotationService | null,
    thesisId: string,
    thesisVersionId: string
) {
    const subKey = `${thesisId}/${thesisVersionId}`;
    const enabled = !!service && !!thesisId && !!thesisVersionId;

    const [snapshot, setSnapshot] = useState<{
        key: string | null;
        annotations: AnnotationResponseDto[];
        error?: unknown;
    }>({ key: null, annotations: [] });

    useEffect(() => {
        if (!service || !thesisId || !thesisVersionId) return;

        return service.subscribe(
            thesisId,
            thesisVersionId,
            (next) =>
                setSnapshot({ key: subKey, annotations: next }),
            (err) =>
                setSnapshot({ key: subKey, annotations: [], error: err })
        );
    }, [service, thesisId, thesisVersionId, subKey]);

    const ready = enabled && snapshot.key === subKey;
    const annotations = ready ? snapshot.annotations : [];
    const unresolvedCount = annotations.filter((a) => !a.isResolved).length;
    const resolvedCount = annotations.length - unresolvedCount;

    return {
        annotations,
        unresolvedCount,
        resolvedCount,
        isLoading: enabled && !ready,
        error: ready ? snapshot.error : undefined,
    };
}

export function useCreateAnnotationLive(service: AnnotationService) {
    return useMutation({
        mutationFn: ({
            thesisId,
            thesisVersionId,
            input,
        }: {
            thesisId: string;
            thesisVersionId: string;
            input: Omit<CreateAnnotationDto, "thesisVersionId">;
        }) => service.createAnnotation(thesisId, thesisVersionId, input),
    });
}

/** Admin publication of a pending faculty/program-head comment. */
export function useApproveAnnotationLive(service: AnnotationService) {
    return useMutation({
        mutationFn: ({
            thesisId,
            thesisVersionId,
            annotationId,
        }: {
            thesisId: string;
            thesisVersionId: string;
            annotationId: string;
        }) => service.approveAnnotation(thesisId, thesisVersionId, annotationId),
    });
}

/**
 * Admin bulk publication: approves every pending comment on the active
 * thesis version in one request so the whole thesis is cleared at once.
 * Resolves with the number of comments that were approved.
 */
export function useApproveAllAnnotationsLive(service: AnnotationService) {
    return useMutation({
        mutationFn: ({
            thesisId,
            thesisVersionId,
        }: {
            thesisId: string;
            thesisVersionId: string;
        }) => service.approveAllAnnotations(thesisId, thesisVersionId),
    });
}

/**
 * In-place edit of the author's one comment on a version (text only — the
 * highlight anchor never moves). Rejects with `AnnotationEditLockedError`
 * once the comment has been approved.
 */
export function useUpdateAnnotationLive(service: AnnotationService) {
    return useMutation({
        mutationFn: ({
            thesisId,
            thesisVersionId,
            annotationId,
            dto,
        }: {
            thesisId: string;
            thesisVersionId: string;
            annotationId: string;
            dto: UpdateAnnotationDto;
        }) =>
            service.updateAnnotation(
                thesisId,
                thesisVersionId,
                annotationId,
                dto
            ),
    });
}

export function useResolveAnnotationLive(service: AnnotationService) {
    return useMutation({
        mutationFn: ({
            thesisId,
            thesisVersionId,
            annotationId,
            dto,
        }: {
            thesisId: string;
            thesisVersionId: string;
            annotationId: string;
            dto: ResolveAnnotationDto;
        }) => service.resolveAnnotation(thesisId, thesisVersionId, annotationId, dto),
    });
}

export function useDeleteAnnotationLive(service: AnnotationService) {
    return useMutation({
        mutationFn: ({
            thesisId,
            thesisVersionId,
            annotationId,
        }: {
            thesisId: string;
            thesisVersionId: string;
            annotationId: string;
        }) => service.deleteAnnotation(thesisId, thesisVersionId, annotationId),
    });
}
