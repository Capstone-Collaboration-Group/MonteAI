// apps/web/src/lib/access.ts
//
// Client-side role vocabulary for the web workspace. These lists mirror the
// server's [Authorize] policies — they gate navigation and routes for UX, but
// the API remains the source of truth for every action.
import type { AuthUser } from "@monteai/types";

export type AppRole = AuthUser["role"];

/** Admin + ProgramHead management surface. */
export const STAFF_ROLES: readonly AppRole[] = ["Admin", "ProgramHead"];

/** Roles that may own a manuscript submission. */
export const SUBMITTER_ROLES: readonly AppRole[] = ["Student", "Faculty"];

/** Roles that may open the research-groups workspace. */
export const GROUP_ROLES: readonly AppRole[] = [
  "Student",
  "Faculty",
  "ProgramHead",
  "Admin",
];

export function hasRole(
  role: string | null | undefined,
  allowed: readonly AppRole[],
): boolean {
  return !!role && (allowed as readonly string[]).includes(role);
}

export function isAdminRole(role: string | null | undefined): boolean {
  return role === "Admin";
}

export function isStaffRole(role: string | null | undefined): boolean {
  return role === "Admin" || role === "ProgramHead";
}

export function canSubmitThesisRole(role: string | null | undefined): boolean {
  return role === "Student" || role === "Faculty";
}

/** Guest and internal panelist accounts: browse + comment only. */
export function isReviewOnlyRole(role: string | null | undefined): boolean {
  return role === "Guest" || role === "Panelist";
}

/** Schedule writes are Admin/ProgramHead on the server. */
export function canEditScheduleRole(role: string | null | undefined): boolean {
  return role === "Admin" || role === "ProgramHead";
}
