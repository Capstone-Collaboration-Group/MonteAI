import type { FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    getDocs,
    getDoc,
    getFirestore,
    onSnapshot,
    orderBy,
    query,
    updateDoc,
    where,
    writeBatch,
    type DocumentData,
    type Firestore,
    type QuerySnapshot,
} from "firebase/firestore";
import type {
    AnnotationResponseDto,
    CreateAnnotationDto,
    ResolveAnnotationDto,
    UpdateAnnotationDto,
} from "@monteai/types";
import { AnnotationEditLockedError, AnnotationLimitError } from "./errors";
import { APPROVING_ROLES } from "./roles";
import type {
    AnnotationErrorListener,
    AnnotationListener,
    AnnotationService,
} from "./types";

const COLLECTION = "theses";

export class LiveAnnotationService implements AnnotationService {
    private readonly db: Firestore;
    private readonly auth: Auth;

    constructor(app: FirebaseApp) {
        this.db = getFirestore(app);
        this.auth = getAuth(app);
    }

    private annotationsCollection(thesisId: string, thesisVersionId: string) {
        return collection(
            this.db,
            COLLECTION,
            thesisId,
            "versions",
            thesisVersionId,
            "annotations"
        );
    }

    currentReviewerId(): string | null {
        return this.auth.currentUser?.uid ?? null;
    }

    private annotationDoc(
        thesisId: string,
        thesisVersionId: string,
        annotationId: string
    ) {
        return doc(
            this.db,
            COLLECTION,
            thesisId,
            "versions",
            thesisVersionId,
            "annotations",
            annotationId
        );
    }

    private fromSnapshot(
        thesisId: string,
        thesisVersionId: string,
        snap: QuerySnapshot<DocumentData>
    ): AnnotationResponseDto[] {
        return snap.docs.map((d) => this.toDto(thesisId, thesisVersionId, d.id, d.data()));
    }

    private toDto(
        thesisId: string,
        thesisVersionId: string,
        id: string,
        data: DocumentData
    ): AnnotationResponseDto {
        const rawStatus = data.status;
        return {
            id,
            thesisId,
            thesisVersionId,
            reviewerId: data.reviewerId ?? "",
            comment: data.comment ?? "",
            highlightedText: data.highlightedText ?? undefined,
            positionJson: data.positionJson ?? "{}",
            pageNumber: data.pageNumber ?? 1,
            isResolved: Boolean(data.isResolved),
            resolvedAt: data.resolvedAt ?? "",
            createdAt: data.createdAt ?? "",
            resolverNote: data.resolverNote ?? undefined,
            authorRole: data.authorRole ?? undefined,
            // Legacy documents predate the approval workflow — treat them as
            // already approved so existing comments stay visible.
            status: rawStatus === "pending" ? "pending" : "approved",
            approvedBy: data.approvedBy ?? undefined,
            approvedAt: data.approvedAt ?? undefined,
            editedAt: data.editedAt ?? undefined,
        };
    }

    async getAnnotations(
        thesisId: string,
        thesisVersionId: string
    ): Promise<AnnotationResponseDto[]> {
        const snap = await getDocs(
            query(
                this.annotationsCollection(thesisId, thesisVersionId),
                orderBy("createdAt", "asc")
            )
        );
        return this.fromSnapshot(thesisId, thesisVersionId, snap);
    }

    subscribe(
        thesisId: string,
        thesisVersionId: string,
        onNext: AnnotationListener,
        onError?: AnnotationErrorListener
    ): () => void {
        return onSnapshot(
            query(
                this.annotationsCollection(thesisId, thesisVersionId),
                orderBy("createdAt", "asc")
            ),
            (snap) => onNext(this.fromSnapshot(thesisId, thesisVersionId, snap)),
            (err) => {
                if (onError) onError(err);
            }
        );
    }

    async createAnnotation(
        thesisId: string,
        thesisVersionId: string,
        input: Omit<CreateAnnotationDto, "thesisVersionId">
    ): Promise<AnnotationResponseDto> {
        const createdAt = new Date().toISOString();
        const reviewerId = this.auth.currentUser?.uid ?? "unknown";
        const authorRole = input.authorRole ?? "";

        // ── One comment per reviewer per version ─────────────────────────
        // Anyone but an Admin who already commented on this version must edit
        // that comment instead of adding a second one. Plain single-field query
        // on reviewerId, so no composite index is needed. Admins are exempt.
        if (authorRole !== "Admin") {
            const existing = await getDocs(
                query(
                    this.annotationsCollection(thesisId, thesisVersionId),
                    where("reviewerId", "==", reviewerId)
                )
            );
            if (!existing.empty) throw new AnnotationLimitError();
        }

        // Admin and ProgramHead comments are their own approval; everyone
        // else's (faculty — students can't annotate) waits for an approver.
        const status = APPROVING_ROLES.has(authorRole) ? "approved" : "pending";

        const ref = await addDoc(
            this.annotationsCollection(thesisId, thesisVersionId),
            {
                reviewerId,
                comment: input.comment,
                highlightedText: input.highlightedText ?? null,
                positionJson: input.positionJson,
                pageNumber: input.pageNumber,
                isResolved: false,
                resolvedAt: "",
                resolverNote: null,
                createdAt,
                authorRole,
                status,
            }
        );

        return {
            id: ref.id,
            thesisId,
            thesisVersionId,
            reviewerId,
            comment: input.comment,
            highlightedText: input.highlightedText,
            positionJson: input.positionJson,
            pageNumber: input.pageNumber,
            isResolved: false,
            resolvedAt: "",
            createdAt,
            resolverNote: undefined,
            authorRole: authorRole || undefined,
            status,
        };
    }

    async updateAnnotation(
        thesisId: string,
        thesisVersionId: string,
        annotationId: string,
        dto: UpdateAnnotationDto
    ): Promise<void> {
        const ref = this.annotationDoc(thesisId, thesisVersionId, annotationId);
        const snap = await getDoc(ref);
        if (!snap.exists()) throw new Error("Comment not found.");

        const data = snap.data();
        const uid = this.auth.currentUser?.uid ?? "unknown";

        // Editing is locked the moment a comment is approved (published).
        // Carve-out: an approver (Admin / Program Head) editing their OWN
        // comment stays allowed, since their comments are approved the
        // instant they're written.
        const ownApprovedAuthorComment =
            APPROVING_ROLES.has(String(data.authorRole ?? "")) &&
            data.reviewerId === uid;
        const isPending = data.status === "pending";
        if (!isPending && !ownApprovedAuthorComment)
            throw new AnnotationEditLockedError();

        await updateDoc(ref, {
            comment: dto.comment,
            editedAt: new Date().toISOString(),
        });
    }

    async resolveAnnotation(
        thesisId: string,
        thesisVersionId: string,
        annotationId: string,
        dto: ResolveAnnotationDto
    ): Promise<void> {
        await updateDoc(
            this.annotationDoc(thesisId, thesisVersionId, annotationId),
            {
                isResolved: dto.isResolved,
                resolverNote: dto.resolverNote ?? null,
                resolvedAt: dto.isResolved ? new Date().toISOString() : "",
            }
        );
    }

    async approveAnnotation(
        thesisId: string,
        thesisVersionId: string,
        annotationId: string
    ): Promise<void> {
        await updateDoc(
            this.annotationDoc(thesisId, thesisVersionId, annotationId),
            {
                status: "approved",
                approvedBy: this.auth.currentUser?.uid ?? "unknown",
                approvedAt: new Date().toISOString(),
            }
        );
    }

    async deleteAnnotation(
        thesisId: string,
        thesisVersionId: string,
        annotationId: string
    ): Promise<void> {
        await deleteDoc(this.annotationDoc(thesisId, thesisVersionId, annotationId));
    }

    async approveAllAnnotations(
        thesisId: string,
        thesisVersionId: string
    ): Promise<number> {
        // Legacy documents carry no status field and already count as
        // approved, so querying `status == "pending"` selects exactly the
        // comments still waiting on an admin.
        const snap = await getDocs(
            query(
                this.annotationsCollection(thesisId, thesisVersionId),
                where("status", "==", "pending")
            )
        );

        if (snap.empty) return 0;

        const approvedBy = this.auth.currentUser?.uid ?? "unknown";
        const approvedAt = new Date().toISOString();
        const batch = writeBatch(this.db);

        snap.docs.forEach((d) =>
            batch.update(d.ref, { status: "approved", approvedBy, approvedAt })
        );

        await batch.commit();
        return snap.size;
    }
}
