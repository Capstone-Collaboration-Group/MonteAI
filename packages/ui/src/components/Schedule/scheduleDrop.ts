// ─── Drag-and-drop scheduling helpers ───────────────────────────────────────
// Pure functions shared by ScheduleCalendar's drop targets. The slot search
// mirrors ScheduleRepository's conflict rules so a client-computed drop never
// bounces off the server with a 400:
//
//   • a room is busy when an existing schedule in the SAME room overlaps;
//   • a panelist is busy when they are booked that day in a DIFFERENT room
//     (any time), or in the same room with overlapping times.
//
// Kept dependency-free (types + scheduleTime constants) so it can be unit
// reasoned about without React.

import type { PanelistType, ScheduleResponseDto } from "@monteai/types";
import {
  GRID_END_MIN,
  GRID_START_MIN,
  GRID_SNAP_MIN,
  clampMinutes,
  snapToGrid,
  timeToMinutes,
} from "./scheduleTime";

/** Default defense block created by a drop (2 hours). */
export const DEFAULT_DROP_DURATION_MIN = 120;

/**
 * DataTransfer MIME carrying a dragged schedulable group. The value is JSON
 * `{ thesisId, groupId }`; `text/plain` gets the same payload as a fallback.
 */
export const SCHEDULABLE_DND_MIME = "application/x-monteai-schedulable";

/**
 * Canonical defense venues. Kept beside the drop helpers so the calendar rail
 * and the create modal share one list without a component→component import.
 */
export const VENUES = [
  "Computer Lab 01",
  "Computer Lab 02",
  "Computer Lab 03",
  "Computer Lab 04",
  "Audio-Visual Room",
] as const;

/** Local-date key (`yyyy-mm-dd`) — never UTC-shifted like toISOString(). */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = (date.getMonth() + 1).toString().padStart(2, "0");
  const d = date.getDate().toString().padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * `yyyy-mm-dd` for an API date value. The API serializes DateOnly columns as
 * plain date strings; legacy ISO values fall back to a local date parse.
 */
export function scheduleDateKey(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  return toDateKey(new Date(value));
}

/**
 * Start minute (from midnight) for a pointer drop inside a time-grid element.
 * Snapped to the 30-minute grid and clamped so a full 2-hour block fits
 * before 19:00.
 */
export function snapDropStart(
  clientY: number,
  rect: { top: number },
  durationMin: number = DEFAULT_DROP_DURATION_MIN,
): number {
  const pointerMin = GRID_START_MIN + (clientY - rect.top);
  return clampMinutes(
    snapToGrid(pointerMin),
    GRID_START_MIN,
    GRID_END_MIN - durationMin,
  );
}

function overlaps(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && aEnd > bStart;
}

function panelistIdsOf(schedule: ScheduleResponseDto): string[] {
  return schedule.panelists.map((p) => p.panelistId);
}

/**
 * First free `durationMin` window for `room` on `dateKey`, honouring the
 * selected panelists' other bookings. Scans 07:00 → (19:00 − duration) in
 * 30-minute steps. Returns the start minute, or null when nothing fits.
 */
export function findFirstFreeSlot(
  schedules: ScheduleResponseDto[],
  room: string,
  panelistIds: string[],
  dateKey: string,
  durationMin: number = DEFAULT_DROP_DURATION_MIN,
): number | null {
  const wantedPanelists = new Set(panelistIds.filter(Boolean));
  const sameDay = schedules.filter((s) => scheduleDateKey(s.date) === dateKey);

  for (
    let start = GRID_START_MIN;
    start + durationMin <= GRID_END_MIN;
    start += GRID_SNAP_MIN
  ) {
    const end = start + durationMin;

    const roomBusy = sameDay.some((s) => {
      if (s.roomVenue !== room) return false;
      return overlaps(
        start,
        end,
        timeToMinutes(s.startTime),
        timeToMinutes(s.endingTime),
      );
    });
    if (roomBusy) continue;

    const panelistBusy = sameDay.some((s) => {
      const ids = panelistIdsOf(s);
      if (!ids.some((id) => wantedPanelists.has(id))) return false;
      // Same room + overlapping time only; a different room blocks the whole
      // day (no room-hopping) — the server's HasPanelistConflictAsync rule.
      if (s.roomVenue !== room) return true;
      return overlaps(
        start,
        end,
        timeToMinutes(s.startTime),
        timeToMinutes(s.endingTime),
      );
    });
    if (panelistBusy) continue;

    return start;
  }

  return null;
}

/**
 * Panelist pools carry lowercase UI types ("faculty"/"program-head"/…); the
 * API expects its PascalCase enum names. Shared by both scheduling modals and
 * the drag-and-drop panel.
 */
export function toServerPanelistType(type: string): PanelistType {
  const value = (type ?? "").toLowerCase();
  if (value.includes("admin")) return "Admin";
  if (value.includes("program")) return "ProgramHead";
  if (value.includes("guest")) return "Guest";
  if (value.includes("panelist")) return "Panelist";
  return "Faculty";
}
