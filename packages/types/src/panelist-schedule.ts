// packages/types/src/panelist-schedule.ts

/**
 * Account types that may serve on a defense panel.
 *
 * - Faculty / ProgramHead / Admin — existing institutional accounts.
 * - Panelist — an internal (school-issued email) account created only to
 *   review theses and sit on defense panels.
 * - Guest — an external panelist (no school email). Guest accounts can only
 *   review submitted theses; they hold no faculty or administrative duties.
 */
export type PanelistType =
  | "Faculty"
  | "ProgramHead"
  | "Admin"
  | "Panelist"
  | "Guest";

export interface CreatePanelistScheduleDto {
  scheduleId: string;
  panelistId: string;
  panelistType: PanelistType;
  role?: string;
}

export interface UpdatePanelistScheduleDto {
  panelistType: PanelistType;
  role?: string;
}

export interface PanelistScheduleResponseDto {
  scheduleId: string;
  panelistId: string;
  panelistType: PanelistType;
  /** Display name resolved server-side; fall back to panelistId when absent (mocks/older payloads). */
  panelistName?: string;
  role?: string;
  createdAt?: string;
}

export interface PanelistAssignmentSummary {
  scheduleId: string;
  groupName: string;
  date: string;
  startTime: string;
  endingTime: string;
}

export interface PanelistResponseDto {
  id: string;
  firstName: string;
  middleInitial?: string;
  lastName: string;
  suffix?: string;
  email: string;
  role: string;
  institute?: string;
  position?: string;
  panelistType: PanelistType;
  isActive?: boolean;
  assignments: PanelistAssignmentSummary[];
  isAssigned: boolean;
}
export type PanelistScheduleResponseListDto = PanelistScheduleResponseDto[];