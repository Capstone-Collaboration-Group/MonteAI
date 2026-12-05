// packages/ui/src/components/Schedule/scheduleGroupFilters.ts
//
// Filter vocabulary + matching for the pending-submissions rail. A research
// group is described by its LEADER's academic details (the leader is the
// student who submitted the thesis), so the panel filters on those values:
// Institute (ICS / IBE / ITE), Program (BSIT, BSBA-HRM, …) and Section (A–G).
//
// Matching is deliberately forgiving: the database holds institute values as
// either a code ("ICS") or a full name ("Institute of Computing Studies"),
// programs as codes, and sections as a single letter. Kept dependency-free so
// the rules can be reasoned about (and tested) without React.

import type { SchedulableThesisDto } from "@monteai/types";

/** Institute codes offered by the panel filter. */
export const SCHEDULE_INSTITUTE_OPTIONS = [
  { value: "ICS", label: "Institute of Computing Studies" },
  { value: "IBE", label: "Institute of Business and Entrepreneurship" },
  { value: "ITE", label: "Institute of Teacher Education" },
] as const;

/** Program codes offered by the panel filter (registration vocabulary). */
export const SCHEDULE_PROGRAM_OPTIONS = [
  { value: "BSIT", label: "BS Information Technology" },
  { value: "BSBA-HRM", label: "BS Business Administration – HRM" },
  { value: "BSCPE", label: "BS Computer Engineering" },
  { value: "BSE", label: "BS Entrepreneurship" },
  { value: "BSEd-Sci", label: "BSEd – Science" },
  { value: "BEEd-Gen", label: "BEEd – Generalist" },
  { value: "BECEd", label: "Bachelor of Early Childhood Education" },
  { value: "BTLEd-ICT", label: "BTLEd – ICT" },
] as const;

/** Section letters offered by the panel filter. */
export const SCHEDULE_SECTION_OPTIONS = ["A", "B", "C", "D", "E", "F", "G"] as const;

export interface SchedulableFilters {
  institutes: string[];
  programs: string[];
  sections: string[];
}

export const EMPTY_SCHEDULABLE_FILTERS: SchedulableFilters = {
  institutes: [],
  programs: [],
  sections: [],
};

/** Total selected values across all three dimensions. */
export function activeFilterCount(filters: SchedulableFilters): number {
  return filters.institutes.length + filters.programs.length + filters.sections.length;
}

export function hasActiveFilters(filters: SchedulableFilters): boolean {
  return activeFilterCount(filters) > 0;
}

// Keyword sets mirror @monteai/types' instituteMatchesProgram, with the bare
// "education" keyword intentionally omitted — it would collide with
// "Institute of Business Education".
const INSTITUTE_KEYWORDS: Record<string, string[]> = {
  ICS: ["computing", "computer", "ics"],
  IBE: ["business", "entrepreneurship", "ibe"],
  ITE: ["teaching", "teacher", "technology", "ite"],
};

/** True when a stored institute (code or full name) belongs to `code`. */
export function institutionMatches(code: string, stored: string | null | undefined): boolean {
  const value = (stored ?? "").trim().toLowerCase();
  if (!value) return false;
  const keywords = INSTITUTE_KEYWORDS[code];
  if (!keywords) return value === code.trim().toLowerCase();
  return keywords.some((keyword) => value.includes(keyword));
}

/** Programs compare case-insensitively, ignoring spaces and dashes. */
function normalizeProgram(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "");
}

// The database holds program values both as codes ("BSIT") and as the full
// registration label ("Bachelor of Science in Information Technology"), so a
// strict equality check would silently hide half the groups. Each code also
// matches distinctive phrases from its label; short codes are never used as
// substrings (e.g. "BSE" would match "BSEd-Sci").
const PROGRAM_PHRASES: Record<string, string[]> = {
  BSIT: ["informationtechnology"],
  "BSBA-HRM": ["businessadministration", "humanresourcemanagement"],
  BSCPE: ["computerengineering"],
  BSE: ["entrepreneurship"],
  "BSEd-Sci": ["secondaryeducation"],
  "BEEd-Gen": ["elementaryeducation", "generalist"],
  BECEd: ["earlychildhood"],
  "BTLEd-ICT": ["technologyandlivelihood", "livelihoodeducation"],
};

export function programMatches(code: string, stored: string | null | undefined): boolean {
  const wanted = normalizeProgram(code);
  const value = normalizeProgram(stored);
  if (!wanted || !value) return false;
  if (value === wanted) return true;
  return (PROGRAM_PHRASES[code] ?? []).some((phrase) => value.includes(phrase));
}

/**
 * Short program code for a stored value — "Bachelor of Science in Information
 * Technology" → "BSIT". Unrecognised values pass through unchanged so the
 * card still shows whatever the database holds.
 */
export function programDisplayName(stored: string | null | undefined): string {
  const value = normalizeProgram(stored);
  if (!value) return "";
  for (const [code, phrases] of Object.entries(PROGRAM_PHRASES)) {
    if (value === normalizeProgram(code) || phrases.some((phrase) => value.includes(phrase))) {
      return code;
    }
  }
  return (stored ?? "").trim();
}

/** Sections compare as a single upper-case letter. */
export function sectionMatches(section: string, stored: string | null | undefined): boolean {
  const value = (stored ?? "").trim().toUpperCase();
  return !!value && value === section.trim().toUpperCase();
}

/**
 * Applies the rail filters. Within one dimension the selected values are OR'd
 * (ICS or ITE); across dimensions they are AND'd (ICS **and** BSIT). An empty
 * dimension is unconstrained. A group whose value is missing cannot satisfy a
 * constrained dimension, so it is hidden — the alternative is showing rows the
 * user explicitly filtered out.
 */
export function filterSchedulableGroups(
  groups: SchedulableThesisDto[],
  filters: SchedulableFilters,
): SchedulableThesisDto[] {
  const { institutes, programs, sections } = filters;
  if (!hasActiveFilters(filters)) return groups;

  return groups.filter((group) => {
    if (
      institutes.length > 0 &&
      !institutes.some((code) => institutionMatches(code, group.institute))
    ) {
      return false;
    }

    if (
      programs.length > 0 &&
      !programs.some((code) => programMatches(code, group.leaderProgram))
    ) {
      return false;
    }

    if (
      sections.length > 0 &&
      !sections.some((letter) => sectionMatches(letter, group.leaderSection))
    ) {
      return false;
    }

    return true;
  });
}
