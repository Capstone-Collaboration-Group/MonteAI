// packages/api/src/mockThesisService.ts
import type { ThesisService } from "./types";
import type {
    SubmitThesisDto,
    ThesisResponseDto,
    ThesisCountsDto,
    ThesisCatalogFilter,
    UpdateThesisDto,
    IngestThesisDto,
    IngestThesisResponseDto,
    CreateAnnotationDto,
    ResolveAnnotationDto,
    ThesisVersion,
    AnnotationResponseDto,
    ThesisProgram,
    SchedulableThesisDto,
} from "@monteai/types";
import { instituteMatchesProgram, normalizeThesisStatus } from "@monteai/types";
import { MOCK_THESIS_PDF_DATA_URL } from "./mockThesisPdf";
import { hasSchedule, findScheduleByGroup } from "../schedule/mockScheduleService";

function delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

// A small thesis-shaped PDF with real bookmarks, embedded offline so the
// table-of-contents dropdown works without network access.
const TEST_PDF = MOCK_THESIS_PDF_DATA_URL;

// A larger remote PDF with its own outline, useful for exercising lazy
// rendering / performance in dev.
const REMOTE_TEST_PDF = "https://arxiv.org/pdf/1708.08021";



// ── Theses ────────────────────────────────────────────────────────────────────

function buildTheses(): ThesisResponseDto[] {
    return [
        {
            id: "t1",
            title: "Assessing Cloud-based Platforms for Self-Paced Skill Enhancement",
            status: "Published",
            authors: ["Charles Balaguer", "Angelica Buenaagua", "John Christian Joyo", "Reca Mae Montebon"],
            submittedAt: "2026-05-20T10:00:00.000Z",
            reviewedAt: "2026-06-06T13:00:00.000Z",
            approvedAt: "2026-06-15T15:00:00.000Z",
            indexedAt: "2026-06-15T15:00:00.000Z",
            rejectedAt: "",
            updatedAt: "2026-06-15T15:00:00.000Z",
            filePath: TEST_PDF,
            uploadedById: "CharlesID",
            abstract: "Abstract Ngani",
            institute: "Institute of Computing Studies",
            pineconeStatus: "Indexed",
            groupId: '',
            scheduledAt: '',
            scheduledVenue: '',
            // One fixture per badge so the desktop registry renders all three.
            submitterRole: "Student",
        },
        {
            id: "t2",
            title: "AI-Driven Phishing & Social Engineering Detection",
            status: "Under Review",
            authors: ["Liyo Wang", "Jazon Williams Chang", "Jake Laurence Galgo"],
            submittedAt: "2026-05-24T11:00:00.000Z",
            reviewedAt: "2026-06-06T13:00:00.000Z",
            approvedAt: "",
            indexedAt: "",
            rejectedAt: "",
            updatedAt: "2026-06-06T13:00:00.000Z",
            filePath: REMOTE_TEST_PDF,
            uploadedById: "LiyoID",
            abstract: "Abstract Ngani",
            institute: "Institute of Business and Entrepreneurship",
            pineconeStatus: "None",
            groupId: '123123',
            scheduledAt: '',
            scheduledVenue: '',
            submitterRole: "Faculty",
        },
        {
            id: "t3",
            title: "Modular Refrigeration Monitoring System for School Canteens",
            status: "Pending",
            authors: ["Mika Reyes", "Paolo Santos"],
            submittedAt: "2026-06-02T09:00:00.000Z",
            reviewedAt: "",
            approvedAt: "",
            indexedAt: "",
            rejectedAt: "",
            updatedAt: "2026-06-02T09:00:00.000Z",
            filePath: TEST_PDF,
            uploadedById: "MikaID",
            abstract: "Abstract Pa rin",
            institute: "Institute of Teacher Education",
            pineconeStatus: "None",
            groupId: 'research-group-1',
            scheduledAt: '',
            scheduledVenue: '',
            submitterRole: "Admin",
        },
        {
            // "For Revision" (stored as "Revision") — the second schedulable
            // status, so the pending rail fixture covers both badges.
            id: "t4",
            title: "Adaptive Learning Module for Senior High School Mathematics",
            status: "Revision",
            authors: ["Nico Dela Cruz", "Bea Mendoza"],
            submittedAt: "2026-06-05T08:30:00.000Z",
            reviewedAt: "2026-06-08T10:00:00.000Z",
            approvedAt: "",
            indexedAt: "",
            rejectedAt: "",
            updatedAt: "2026-06-10T14:00:00.000Z",
            filePath: REMOTE_TEST_PDF,
            uploadedById: "student-2",
            abstract: "Abstract for revision",
            institute: "Institute of Computing Studies",
            pineconeStatus: "None",
            groupId: 'research-group-2',
            scheduledAt: '',
            scheduledVenue: '',
            submitterRole: "Student",
        },
    ];
}

const thesesMap = new Map<string, ThesisResponseDto>();
buildTheses().forEach((t) => thesesMap.set(t.id, t));

// A booked group's thesis reads as "Scheduled" in the mock, mirroring the
// server's CreateScheduleAsync status flip (the mock schedule service keeps
// the group link, the thesis fixture keeps its original status).
function withMockStatus(thesis: ThesisResponseDto): ThesisResponseDto {
    if (thesis.groupId && hasSchedule(thesis.groupId)) {
        return { ...thesis, status: "Scheduled" };
    }
    return thesis;
}

// Research-group identity for the mock schedulable panel. Mirrors the group
// fixtures in mockResearchGroupService (same ids/names) so a dropped card
// reads exactly like a live one.
const MOCK_SCHEDULABLE_GROUPS: Record<
    string,
    {
        groupName: string;
        researchTitle: string;
        institute: string;
        leaderId: string;
        leaderName: string;
        leaderProgram: string;
        leaderSection: string;
    }
> = {
    "research-group-1": {
        groupName: "Group Alpha",
        researchTitle: "AI-Driven Student Performance Prediction",
        institute: "Institute of Computing Studies",
        leaderId: "student-1",
        leaderName: "Student One",
        leaderProgram: "BSIT",
        leaderSection: "A",
    },
    "research-group-2": {
        groupName: "Group Beta",
        researchTitle: "Smart Attendance Monitoring System",
        institute: "Institute of Computing Studies",
        leaderId: "student-2",
        leaderName: "Student Two",
        leaderProgram: "BSCPE",
        leaderSection: "B",
    },
    "research-group-3": {
        groupName: "Group Gamma",
        researchTitle: "Blockchain-Based Academic Records Management",
        institute: "Institute of Computing Studies",
        leaderId: "student-3",
        leaderName: "Student Three",
        leaderProgram: "BSIT",
        leaderSection: "C",
    },
};


// mockThesisService.ts

function buildVersions(): Map<string, ThesisVersion[]> {
    const map = new Map<string, ThesisVersion[]>();

    map.set("t1", [
        {
            id: "v1-t1",
            thesisId: "t1",
            versionNumber: 1,
            filePath: TEST_PDF,
            uploadedById: "CharlesID",
            uploadedAt: "2023-01-15T00:00:00.000Z",
            changeNote: "Initial submission",
        },
        {
            id: "v2-t1",
            thesisId: "t1",
            versionNumber: 2,
            filePath: TEST_PDF,
            uploadedById: "CharlesID",
            uploadedAt: "2023-03-20T00:00:00.000Z",
            changeNote: "Revised Chapter 3",
        },
    ]);

    map.set("t2", [
        {
            id: "v1-t2",
            thesisId: "t2",
            versionNumber: 1,
            filePath: REMOTE_TEST_PDF,
            uploadedById: "LiyoID",
            uploadedAt: "2023-06-10T00:00:00.000Z",
            changeNote: "Initial submission",
        },
    ]);

    return map;
}

const versionsMap = buildVersions();

// ── Annotations ───────────────────────────────────────────────────────────────
//
// Key: `${thesisId}::${versionId}` → AnnotationResponseDto[]
// Seeded with one example annotation on t1/v2-t1 so the sidebar
// renders something on first load.

const annotationsMap = new Map<string, AnnotationResponseDto[]>();

annotationsMap.set("t1::v2-t1", [
    {
        id: "ann-1",
        thesisId: "t1",
        thesisVersionId: "v2-t1",
        reviewerId: "reviewer-1",
        comment: "Please clarify the methodology in this section.",
        highlightedText: "The proposed framework was evaluated using…",
        positionJson: JSON.stringify({
            boundingRect: { x1: 100, y1: 200, x2: 400, y2: 220, width: 800, height: 1100, pageNumber: 1 },
            rects: [{ x1: 100, y1: 200, x2: 400, y2: 220, width: 800, height: 1100, pageNumber: 1 }],
            pageNumber: 1,
        }),
        pageNumber: 1,
        isResolved: true,
        resolvedAt: "",
        createdAt: "2023-04-01T10:00:00.000Z",
    },
]);

function annotationKey(thesisId: string, versionId: string) {
    return `${thesisId}::${versionId}`;
}

// ── Service ───────────────────────────────────────────────────────────────────

function catalogRecords(filter: ThesisCatalogFilter = {}) {
    return [...thesesMap.values()].map(withMockStatus).filter((thesis) =>
        (!filter.program || instituteMatchesProgram(thesis.institute, filter.program)) &&
        (!filter.status || normalizeThesisStatus(thesis.status) === filter.status),
    );
}

export const mockThesisService: ThesisService = {

    // Theses
    async getThesis(thesisId) {
        await delay(150);
        const thesis = thesesMap.get(thesisId);
        return thesis ? withMockStatus(thesis) : null;
    },

    // The mock can't resolve the caller's group — closest analog is the most
    // recently submitted thesis (what a fresh student demo expects to see).
    async getMyThesis() {
        await delay(150);
        const all = Array.from(thesesMap.values());
        return all.length ? withMockStatus(all[all.length - 1]) : null;
    },

    async getTheses(program?: ThesisProgram) {
        await delay(300);
        const all = Array.from(thesesMap.values()).map(withMockStatus);
        // Mirrors the server's ?program= filter so mock and live behave alike.
        return program
            ? all.filter((t) => instituteMatchesProgram(t.institute, program))
            : all;
    },

    async getCatalogPage(filter, page) {
        await delay(250);
        const pageSize = 20;
        const records = catalogRecords(filter).sort((a, b) =>
            (a.submittedAt ?? "").localeCompare(b.submittedAt ?? "") || a.id.localeCompare(b.id),
        );
        return {
            items: records.slice((page - 1) * pageSize, page * pageSize),
            hasMore: records.length > page * pageSize,
        };
    },

    // Mirrors GET /thesis/schedulable: Pending + For Revision (stored
    // "Revision") rows. Pending rows drop out once the group is booked; a
    // For-Revision row stays so the defense can be re-scheduled, and carries
    // the booking a drop would replace.
    async getSchedulableTheses() {
        await delay(200);
        return Array.from(thesesMap.values())
            .filter((t) => {
                const status = (t.status ?? "").trim().toLowerCase();
                const isRevision = status === "revision" || status === "for revision";
                if (status !== "pending" && !isRevision) return false;
                if (!t.groupId) return false;
                if (hasSchedule(t.groupId) && !isRevision) return false;
                return true;
            })
            .map((t): SchedulableThesisDto => {
                const group = t.groupId ? MOCK_SCHEDULABLE_GROUPS[t.groupId] : undefined;
                const existing = t.groupId ? findScheduleByGroup(t.groupId) : null;
                return {
                    thesisId: t.id,
                    groupId: t.groupId ?? "",
                    title: t.title,
                    status: t.status,
                    groupName: group?.groupName ?? "Research Group",
                    researchTitle: group?.researchTitle ?? t.title ?? "",
                    institute: group?.institute ?? t.institute,
                    leaderId: group?.leaderId ?? t.uploadedById,
                    leaderName: group?.leaderName ?? t.uploadedById,
                    leaderProgram: group?.leaderProgram,
                    leaderSection: group?.leaderSection,
                    authors: t.authors ?? [],
                    submittedAt: t.submittedAt,
                    uploadedById: t.uploadedById,
                    existingScheduleId: existing?.scheduleId,
                    existingScheduleDate: existing?.date,
                    existingScheduleStartTime: existing?.startTime,
                    existingScheduleEndingTime: existing?.endingTime,
                    existingScheduleRoom: existing?.roomVenue,
                };
            })
            .sort((a, b) => (a.submittedAt ?? "").localeCompare(b.submittedAt ?? ""));
    },

    // Mirrors GET /thesis/counts: one pass over the in-memory rows, bucketed
    // exactly like the server (case-insensitive, "Published" kept as the
    // legacy alias for "Indexed" used by this fixture).
    async getThesisCounts() {
        await delay(200);
        const counts: ThesisCountsDto = {
            total: 0,
            pending: 0,
            underReview: 0,
            revision: 0,
            approved: 0,
            scheduled: 0,
            indexed: 0,
            indexedByYear: [],
            rejected: 0,
            other: 0,
            awaitingReview: 0,
            approvedOrScheduled: 0,
        };

        const indexedByYear = new Map<number, number>();
        for (const thesis of catalogRecords()) {
            counts.total += 1;
            const status = normalizeThesisStatus(thesis.status);
            switch (status) {
                case "pending": counts.pending += 1; break;
                case "under review": counts.underReview += 1; break;
                case "revision": counts.revision += 1; break;
                case "approved": counts.approved += 1; break;
                case "scheduled": counts.scheduled += 1; break;
                case "indexed": {
                    counts.indexed += 1;
                    const year = new Date(thesis.indexedAt ?? "").getUTCFullYear();
                    if (Number.isFinite(year)) indexedByYear.set(year, (indexedByYear.get(year) ?? 0) + 1);
                    break;
                }
                case "rejected": counts.rejected += 1; break;
                default: counts.other += 1; break;
            }
        }

        counts.awaitingReview = counts.pending + counts.underReview + counts.revision;
        counts.approvedOrScheduled = counts.approved + counts.scheduled;
        counts.indexedByYear = [...indexedByYear].sort(([a], [b]) => a - b)
            .map(([year, count]) => ({ year, count }));
        return counts;
    },

    async searchTheses(query, mode, filter) {
        await delay(mode === "exact" ? 250 : 400);
        const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
        const all = catalogRecords(filter);
        const scored = all
            .map((thesis) => {
                const title = thesis.title?.toLowerCase() ?? "";
                const authors = thesis.authors.join(" ").toLowerCase();
                const abstract = thesis.abstract?.toLowerCase() ?? "";
                const matches = terms.filter((term) =>
                    `${title} ${authors} ${abstract}`.includes(term),
                ).length;
                const titleMatches = terms.filter((term) => title.includes(term)).length;
                return { thesis, matches, titleMatches, title };
            })
            .filter((item) => mode === "semantic" ? item.matches > 0 : item.matches === terms.length)
            .sort((a, b) =>
                mode === "semantic"
                    ? b.matches - a.matches || b.titleMatches - a.titleMatches
                    : Number(b.title === query.toLowerCase()) - Number(a.title === query.toLowerCase())
                        || b.titleMatches - a.titleMatches,
            )
            .slice(0, 10);
        return scored.map(({ thesis }) => thesis);
    },

    async submitThesis(dto: SubmitThesisDto, file: File) {
        await delay(300);

        const id = crypto.randomUUID();

        // Mirrors the live server: admin archival uploads (those carrying
        // authors + publication year) are auto-indexed in one step, while
        // student submissions stay Pending for the approve flow.
        const autoIndexed = (dto.authors?.length ?? 0) > 0 && !!dto.publicationYear;

        const newThesis = {
            id,
            title: dto.title,
            abstract: dto.abstract,
            filePath: file.name,
            uploadedById: dto.uploadedById,
            status: autoIndexed ? "Indexed" : "Pending",
            authors: dto.authors ?? [],
            publicationYear: dto.publicationYear,
            authorsWithheld: dto.authorsWithheld ?? false,
            institute: "",
            pineconeStatus: autoIndexed ? "Indexed" : "None",
            approvedAt: "",
            indexedAt: autoIndexed ? new Date().toISOString() : "",
            rejectedAt: "",
            reviewedAt: "",
            updatedAt: new Date().toISOString(),
            submittedAt: new Date().toISOString(),
            groupId: "",
            scheduledAt: new Date().toISOString(),
            scheduledVenue: "",
            // The mock has no caller identity: authors + year marks an admin
            // archival upload, everything else reads as a student submission.
            submitterRole: autoIndexed ? "Admin" : "Student",
        } as ThesisResponseDto;
        thesesMap.set(id, newThesis);
        return newThesis;
    },

    async ingestThesis(dto: IngestThesisDto) {
        await delay(300);
        const existing = thesesMap.get(dto.thesisId);
        if (!existing) {
            return { thesisId: dto.thesisId, vectorCount: 0, status: "Failed" } as IngestThesisResponseDto;
        }
        // Mirrors the live pipeline: the row is approved and the single
        // metadata vector lands synchronously. An approval-time visibility
        // decision overrides the stored flag, exactly like the server.
        thesesMap.set(dto.thesisId, {
            ...existing,
            status: "Approved",
            pineconeStatus: "Indexed",
            indexedAt: new Date().toISOString(),
            authorsWithheld: dto.authorsWithheld ?? existing.authorsWithheld ?? false,
        });
        return { thesisId: dto.thesisId, vectorCount: 1, status: "Indexed" } as IngestThesisResponseDto;
    },

    async updateThesis(thesisId, dto: UpdateThesisDto) {
        await delay(300);
        const existing = thesesMap.get(thesisId);
        if (!existing) return false;
        thesesMap.set(thesisId, { ...existing, ...dto });
        return true;
    },

    async getDownloadUrl(thesisId) {
        await delay(300);
        const existing = thesesMap.get(thesisId);
        if (!existing || !existing.filePath) return null;
        return { url: existing.filePath };
    },

    async updateThesisStatus(thesisId, status) {
        await delay(300);
        const existing = thesesMap.get(thesisId);
        if (!existing) return false;
        // Mirrors the server switch: Rejected / Revision pull the thesis out
        // of the published index (clears the sticky Pinecone flag), Indexed
        // sets it, every other transition leaves it alone.
        const pineconeStatus =
            status === "Rejected" || status === "Revision"
                ? "None"
                : status === "Indexed"
                  ? "Indexed"
                  : existing.pineconeStatus;
        thesesMap.set(thesisId, { ...existing, status, pineconeStatus } as ThesisResponseDto);
        return true;
    },

    async deleteThesis(thesisId) {
        await delay(300);
        return thesesMap.delete(thesisId);
    },

    async setAuthorsWithheld(thesisId, authorsWithheld) {
        await delay(250);
        const existing = thesesMap.get(thesisId);
        if (!existing) return false;
        thesesMap.set(thesisId, { ...existing, authorsWithheld });
        return true;
    },

    async createThesisVersion(
        thesisId: string,
        file: File,
        changeNote?: string,
        abstractText?: string,
    ): Promise<boolean> {
        await delay(300);
        const versions = versionsMap.get(thesisId) ?? [];
        const nextNumber = versions.length
            ? Math.max(...versions.map((v) => v.versionNumber)) + 1
            : 1;

        versionsMap.set(thesisId, [
            ...versions,
            {
                id: crypto.randomUUID(),
                thesisId,
                versionNumber: nextNumber,
                filePath: file.name,
                uploadedById: "mock-uploader",
                uploadedAt: new Date().toISOString(),
                changeNote: changeNote ?? "",
            },
        ]);

        // The mock stores the latest abstract directly on the row — mirrors the
        // server resolving the newest version's entry from Firestore.
        if (abstractText) {
            const thesis = thesesMap.get(thesisId);
            if (thesis) thesesMap.set(thesisId, { ...thesis, abstract: abstractText });
        }

        return true;
    },

    // Latest-only delete (3→2→1). While the defense is scheduled the initial
    // version is protected; deleting the final version otherwise removes the
    // whole thesis + its annotations — same rules as the server.
    async deleteThesisVersion(thesisId: string, versionId: string): Promise<boolean> {
        await delay(300);
        const versions = versionsMap.get(thesisId);
        if (!versions) return false;

        const sorted = [...versions].sort((a, b) => a.versionNumber - b.versionNumber);
        const target = sorted.find((v) => v.id === versionId);
        if (!target) return false;

        const thesis = thesesMap.get(thesisId);
        const isScheduled = (thesis?.status ?? "").trim().toLowerCase() === "scheduled";
        if (target.versionNumber <= 1 && isScheduled) {
            throw new Error(
                "The initial version can't be deleted because the defense is scheduled."
            );
        }

        if (sorted[sorted.length - 1].id !== versionId) {
            throw new Error("Only the latest thesis version can be deleted.");
        }

        const dropAnnotations = (predicate: (key: string) => boolean) => {
            for (const key of [...annotationsMap.keys()]) {
                if (predicate(key)) annotationsMap.delete(key);
            }
        };

        if (sorted.length === 1) {
            thesesMap.delete(thesisId);
            versionsMap.delete(thesisId);
            dropAnnotations((key) => key.startsWith(`${thesisId}::`));
            return true;
        }

        versionsMap.set(thesisId, versions.filter((v) => v.id !== versionId));
        dropAnnotations((key) => key === `${thesisId}::${versionId}`);
        return true;
    },

    // Versions
    async getVersions(thesisId) {
        await delay(150);
        return versionsMap.get(thesisId) ?? [];
    },

    async getVersionFile(versionId: string) {
        await delay(150);
        for (const versions of versionsMap.values()) {
            const version = versions.find((v) => v.id === versionId);
            if (version?.filePath) return { url: version.filePath };
        }
        return null;
    },

    // Annotations
    async getAnnotations(thesisId, versionId) {
        await delay(150);
        return annotationsMap.get(annotationKey(thesisId, versionId)) ?? [];
    },

    async createAnnotation(thesisId, dto: CreateAnnotationDto) {
        await delay(200);
        const key = annotationKey(thesisId, dto.thesisVersionId);
        const existing = annotationsMap.get(key) ?? [];
        const newAnnotation: AnnotationResponseDto = {
            id: crypto.randomUUID(),
            thesisId,
            thesisVersionId: dto.thesisVersionId,
            reviewerId: "mock-reviewer",
            comment: dto.comment,
            highlightedText: dto.highlightedText,
            positionJson: dto.positionJson,
            pageNumber: dto.pageNumber,
            isResolved: false,
            resolvedAt: "",
            createdAt: new Date().toISOString(),
        };
        annotationsMap.set(key, [...existing, newAnnotation]);
        return true;
    },

    async resolveAnnotation(thesisId, annotationId, dto: ResolveAnnotationDto) {
        await delay(200);
        // Search across all version keys for this thesis
        for (const [key, annotations] of annotationsMap.entries()) {
            if (!key.startsWith(`${thesisId}::`)) continue;
            const idx = annotations.findIndex((a) => a.id === annotationId);
            if (idx === -1) continue;
            const updated = [...annotations];
            updated[idx] = {
                ...updated[idx],
                isResolved: dto.isResolved,
                resolverNote: dto.resolverNote,
                resolvedAt: dto.isResolved ? new Date().toISOString() : "",
            };
            annotationsMap.set(key, updated);
            return true;
        }
        return false;
    },

    async deleteAnnotation(thesisId, annotationId) {
        await delay(200);
        for (const [key, annotations] of annotationsMap.entries()) {
            if (!key.startsWith(`${thesisId}::`)) continue;
            const filtered = annotations.filter((a) => a.id !== annotationId);
            if (filtered.length !== annotations.length) {
                annotationsMap.set(key, filtered);
                return true;
            }
        }
        return false;
    },

    async generateProceedings(thesisId) {
        await delay(300);
        return new Blob([`Mock Proceedings for thesis ${thesisId}`], {
            type: "application/pdf",
        });
    },
};
