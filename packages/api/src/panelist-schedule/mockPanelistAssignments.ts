import type { PanelistAssignmentSummary, PanelistScheduleResponseDto } from "@monteai/types";

const seed = [
  ["schedule-1", "faculty-1", "Faculty"],
  ["schedule-1", "programhead-1", "ProgramHead"],
  ["schedule-2", "programhead-2", "ProgramHead"],
  ["schedule-3", "faculty-1", "Faculty"],
] as const;

export const mockPanelistAssignments = new Map<string, PanelistScheduleResponseDto>(
  seed.map(([scheduleId, panelistId, panelistType]) => [
    `${scheduleId}-${panelistId}`,
    { scheduleId, panelistId, panelistType, createdAt: new Date().toISOString() },
  ]),
);

const seedDetails: Record<string, Omit<PanelistAssignmentSummary, "scheduleId">> = {
  "schedule-1": { groupName: "Group Alpha", date: "2026-11-22", startTime: "08:00", endingTime: "09:00" },
  "schedule-2": { groupName: "Group Beta", date: "2026-11-23", startTime: "13:00", endingTime: "14:00" },
  "schedule-3": { groupName: "Group Gamma", date: "2026-11-22", startTime: "10:00", endingTime: "11:00" },
};

export function getMockAssignmentSummaries(panelistId: string): PanelistAssignmentSummary[] {
  return [...mockPanelistAssignments.values()]
    .filter((assignment) => assignment.panelistId === panelistId)
    .map(({ scheduleId }) => ({
      scheduleId,
      ...(seedDetails[scheduleId] ?? { groupName: "—", date: "—", startTime: "—", endingTime: "—" }),
    }));
}
