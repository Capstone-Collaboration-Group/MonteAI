// packages/api/src/annotation/errors.ts

/**
 * Thrown by `createAnnotation` when the caller already holds a comment on this
 * thesis version. One comment per reviewer per version: the reviewer is meant
 * to EDIT their existing comment instead of adding another. Admins are exempt
 * from the cap and never see this error.
 *
 * Caught explicitly by the PDF viewer so the toast can say something useful.
 */
export class AnnotationLimitError extends Error {
    constructor(
        message = "You've already commented on this version — edit your comment instead."
    ) {
        super(message);
        this.name = "AnnotationLimitError";
    }
}

/**
 * Thrown by `updateAnnotation` when the target comment can no longer be edited:
 * it has been approved (published), so it's frozen for everyone except an
 * approver (Admin / Program Head) editing their own comment.
 */
export class AnnotationEditLockedError extends Error {
    constructor(
        message = "This comment has been approved and can no longer be edited."
    ) {
        super(message);
        this.name = "AnnotationEditLockedError";
    }
}
