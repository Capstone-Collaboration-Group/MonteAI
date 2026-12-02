import type {
    AnnotationResponseDto,
    CreateAnnotationDto,
    ResolveAnnotationDto,
    UpdateAnnotationDto,
} from "@monteai/types";

export type AnnotationListener = (annotations: AnnotationResponseDto[]) => void;
export type AnnotationErrorListener = (error: unknown) => void;

/**
 * Firestore-backed annotation store. Annotations are intentionally NOT
 * persisted through the REST API / SQL database — they live only under
 * `theses/{thesisId}/versions/{thesisVersionId}/annotations` in Firestore.
 *
 * Comments carry an approval `status`: comments from roles WITHOUT approval
 * power (faculty, adviser) are created "pending" and only become visible to
 * everyone (and printable in the proceedings) after an Admin or Program Head
 * calls `approveAnnotation`. Comments authored by an approval role (Admin,
 * ProgramHead) are approved immediately.
 *
 * A reviewer has at most ONE comment per thesis version: `createAnnotation`
 * throws `AnnotationLimitError` for a second one (Admins exempt), and the
 * existing comment is edited in place through `updateAnnotation` instead.
 */
export interface AnnotationService {
    /**
     * Firebase uid used to author comments — the identity every "is this
     * comment mine?" check compares against. The mock service reports its own
     * constant identity so mock mode behaves like live. Null when signed out.
     */
    currentReviewerId(): string | null;

    /** One-shot read of every annotation for a thesis version. */
    getAnnotations(
        thesisId: string,
        thesisVersionId: string
    ): Promise<AnnotationResponseDto[]>;

    /**
     * Realtime subscription. The listener fires immediately with the current
     * documents, then again on every change. Returns an unsubscribe function.
     */
    subscribe(
        thesisId: string,
        thesisVersionId: string,
        onNext: AnnotationListener,
        onError?: AnnotationErrorListener
    ): () => void;

    /**
     * Creates the caller's comment. Throws `AnnotationLimitError` when the
     * caller already has one on this version (Admins are exempt) — use
     * `updateAnnotation` on the existing comment instead.
     */
    createAnnotation(
        thesisId: string,
        thesisVersionId: string,
        input: Omit<CreateAnnotationDto, "thesisVersionId">
    ): Promise<AnnotationResponseDto>;

    /**
     * Replaces the text of an existing comment in place (highlight/page anchor
     * unchanged). Throws `AnnotationEditLockedError` once the comment is
     * approved — published comments are frozen, except an Admin editing their
     * own admin-authored comment.
     */
    updateAnnotation(
        thesisId: string,
        thesisVersionId: string,
        annotationId: string,
        dto: UpdateAnnotationDto
    ): Promise<void>;

    resolveAnnotation(
        thesisId: string,
        thesisVersionId: string,
        annotationId: string,
        dto: ResolveAnnotationDto
    ): Promise<void>;

    /**
     * Publication of a pending comment by an approver (Admin / Program Head):
     * stamps `status: "approved"`, the approving uid and the timestamp so every
     * subscribed viewer (and the server-side proceedings reader) picks it up.
     */
    approveAnnotation(
        thesisId: string,
        thesisVersionId: string,
        annotationId: string
    ): Promise<void>;

    /**
     * Bulk publication of EVERY pending comment on a thesis version in one
     * call, so an approver (Admin / Program Head) publishes a whole thesis's
     * comments at once instead of clicking each card. Returns how many
     * comments were approved.
     */
    approveAllAnnotations(
        thesisId: string,
        thesisVersionId: string
    ): Promise<number>;

    deleteAnnotation(
        thesisId: string,
        thesisVersionId: string,
        annotationId: string
    ): Promise<void>;
}
