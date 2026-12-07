
import type { FacultyResponseDto } from "./faculty";
import type { ProgramHeadResponseDto } from "./program-head";
import type { AdminResponseDto } from "./admin";
import type { PanelistResponseDto } from "./panelist-schedule";

/**
 * Enriched panelist account returned by `/panelistschedule`. Internal
 * panelist and guest accounts share the Faculty profile shape, so only the
 * lowercase display type distinguishes them from a Faculty candidate.
 */
type PanelistAccountCandidate = Omit<PanelistResponseDto, "panelistType"> & {
  panelistType: "panelist" | "guest";
};

export type PanelistCandidate =
  | (FacultyResponseDto     & { panelistType: "faculty" })
  | (ProgramHeadResponseDto & { panelistType: "program-head" })
  | (AdminResponseDto       & { panelistType: "admin" })
  | PanelistAccountCandidate;

export function getPanelistDisplayName(p: PanelistCandidate): string {
  const mid = p.middleInitial ? ` ${p.middleInitial}.` : "";
  const suf = p.suffix ? ` ${p.suffix}` : "";
  return `${p.firstName}${mid} ${p.lastName}${suf}`;
}

export function getPanelistInitials(p: PanelistCandidate): string {
  return `${p.firstName[0]}${p.lastName[0]}`.toUpperCase();
}