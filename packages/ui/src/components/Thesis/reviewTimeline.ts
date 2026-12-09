import { normalizeThesisStatus, type ThesisResponseDto } from "@monteai/types";
import type { ThesisLifecycleStatus } from "../common/StatusBadge";

export function toThesisLifecycleStatus(status?: string | null): ThesisLifecycleStatus {
  switch (normalizeThesisStatus(status)) {
    case "under review": return "UnderReview";
    case "scheduled": return "Scheduled";
    case "approved": return "Approved";
    case "indexed": return "Indexed";
    case "revision": return "Revision";
    case "rejected": return "Rejected";
    default: return "Pending";
  }
}

type TimelineState = "completed" | "current" | "upcoming" | "skipped";

interface Milestone {
  status: ThesisLifecycleStatus;
  label: string;
  date?: string;
  venue?: string;
}

export function buildThesisReviewTimeline(thesis: ThesisResponseDto) {
  const status = toThesisLifecycleStatus(thesis.status);
  const milestones: Milestone[] = [
    { status: "Pending", label: "Pending", date: thesis.submittedAt },
    { status: "UnderReview", label: "Under Review", date: thesis.reviewedAt },
    { status: "Scheduled", label: "Scheduled", date: thesis.scheduledAt, venue: thesis.scheduledVenue },
    { status: "Approved", label: "Approved", date: thesis.approvedAt },
    { status: "Indexed", label: "Published", date: thesis.indexedAt },
  ];

  // Both decisions can happen before or after the group's defense is booked.
  const decisionIndex = thesis.scheduledAt ? 3 : 2;
  if (status === "Revision") {
    milestones.splice(decisionIndex, 0, { status, label: "Revision requested" });
  } else if (status === "Rejected") {
    milestones.splice(decisionIndex, milestones.length - decisionIndex, {
      status, label: "Rejected", date: thesis.rejectedAt,
    });
  }

  const currentIndex = milestones.findIndex((milestone) => milestone.status === status);

  return milestones.map((milestone, index) => {
    // Dates annotate progress; missing dates or old approval timestamps must
    // not move the current marker away from the manuscript's actual status.
    const state: TimelineState = index === currentIndex ? "current"
      : index > currentIndex ? "upcoming"
      : milestone.status === "Scheduled" && !thesis.groupId && !milestone.date ? "skipped"
      : "completed";

    return {
      ...milestone,
      state,
      date: state === "upcoming" ? undefined : milestone.date,
      venue: state === "upcoming" ? undefined : milestone.venue,
    };
  });
}
