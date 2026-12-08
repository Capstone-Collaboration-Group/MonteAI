import type { PanelistScheduleService } from "./types";
import type {
  CreatePanelistScheduleDto,
  UpdatePanelistScheduleDto,
  PanelistResponseDto,
} from "@monteai/types";
import { getMockFacultyProfiles } from "../faculty/mockFacultyService";
import { getMockAssignmentSummaries, mockPanelistAssignments as assignmentsMap } from "./mockPanelistAssignments";

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const programHeads: Omit<PanelistResponseDto, "assignments" | "isAssigned">[] = [
    {
      id: "programhead-1",
      firstName: "Jose", middleInitial: "R", lastName: "Reyes", suffix: undefined,
      email: "jose.reyes@cdm.edu.ph",
      role: "Program Head",
      institute: "Institute of Computing",
      panelistType: "ProgramHead",
      isActive: true,
    },
    {
      id: "programhead-2",
      firstName: "Ana", middleInitial: "L", lastName: "Lopez", suffix: undefined,
      email: "ana.lopez@cdm.edu.ph",
      role: "Program Head",
      institute: "Institute of Business",
      panelistType: "ProgramHead",
      isActive: true,
    },
];

// ─── Service ──────────────────────────────────────────────────────────────────

export const mockPanelistScheduleService: PanelistScheduleService = {

  // Returns enriched person data — matches GET /panelistschedule.
  async getPanelistSchedules() {
    await delay(300);
    const managed = getMockFacultyProfiles().map((account) => {
      const panelistType: PanelistResponseDto["panelistType"] =
        account.role === "Guest" || account.role === "Panelist" ? account.role : "Faculty";
      return { ...account, panelistType };
    });
    return [...managed, ...programHeads].map((account) => {
      const assignments = getMockAssignmentSummaries(account.id);
      return { ...account, assignments, isAssigned: assignments.length > 0 };
    });
  },

  async getPanelistSchedulesById(panelistId: string) {
    await delay(150);
    return Array.from(assignmentsMap.values()).filter((r) => r.panelistId === panelistId);
  },

  async getPanelistScheduleById(scheduleId: string, panelistId: string) {
    await delay(150);
    return assignmentsMap.get(`${scheduleId}-${panelistId}`) ?? null;
  },

  async createPanelistSchedule(dto: CreatePanelistScheduleDto) {
    await delay(300);
    const key = `${dto.scheduleId}-${dto.panelistId}`;
    if (assignmentsMap.has(key)) return false; // duplicate guard

    assignmentsMap.set(key, {
      scheduleId:  dto.scheduleId,
      panelistId:  dto.panelistId,
      panelistType: dto.panelistType,
      createdAt:   new Date().toISOString(),
    });

    return true;
  },

  async updatePanelistSchedule(scheduleId: string, panelistId: string, dto: UpdatePanelistScheduleDto) {
    await delay(300);
    const key = `${scheduleId}-${panelistId}`;
    const existing = assignmentsMap.get(key);
    if (!existing) return false;

    assignmentsMap.set(key, { ...existing, panelistType: dto.panelistType });
    return true;
  },

  // Fixed: needs both scheduleId and panelistId (composite key)
  async deletePanelistSchedule(scheduleId: string, panelistId: string) {
    await delay(200);
    return assignmentsMap.delete(`${scheduleId}-${panelistId}`);
  },
};
