// packages/api/src/schedule/mockScheduleService.ts
import type { ScheduleService } from "./types";
import type {
  ScheduleResponseDto,
  CreateScheduleDto,
  UpdateScheduleDto,
  UpdateScheduleTimesDto,
  PanelistType,
  PanelistScheduleResponseDto,
  DailyPanelResponseDto,
  UpsertDailyPanelDto,
} from "@monteai/types";

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}


function getMonday(date: Date): Date {
  const day = date.getDay(); // 0 = Sun ... 6 = Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(date);
  monday.setDate(date.getDate() + diffToMonday);
  return monday;
}

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

function parseTimeToMins(timeStr: string): number {
  const [hours, minutes] = timeStr.split(":").map(Number);
  return hours * 60 + minutes;
}

const rooms = ["Computer Laboratory 1", "Computer Laboratory 2", "Computer Laboratory 3", "Computer Laboratory 4", "AVR"];

const groupNames = [
  "Group 302", "Group Balaguer", "Group 101", "Group AVR", "Group Reyes",
  "Group Santos", "Group Cruz", "Group Bautista", "Group Tan", "Group Aguilar",
];

const researchTitles = [
  "Research Project 302", "ICS BSIT Research", "ICS Project 101",
  "AVR Research Initiative", "Smart Campus Monitoring System",
  "Blockchain Framework for Student Records", "IoT-Enabled Attendance System",
  "Machine Learning Grading Assistant", "Predictive Analytics for Enrollment",
  "Automated Thesis Plagiarism Checker",
];

const panelistPool = [
  "Dr. Roland Balmes", "Ms. Jane Doe", "Mr. Mark Luna", "Dr. Ana Reyes",
  "Prof. Carlo Santos", "Dr. Liza Cruz", "Mr. John Tan", "Ms. Grace Aguilar",
];
const institutes = [
  "ibe", "ics", "ite"
];

// Mock thesis ids that actually exist in mockThesisService, so the defense
// sheet's research-title link opens a readable thesis in dev/mock mode.
const mockThesisIds = ["t1", "t2"];


function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function buildSeed(): ScheduleResponseDto[] {
  const monday = getMonday(new Date());
  const schedules: ScheduleResponseDto[] = [];

  for (let i = 0; i < 20; i++) {
    const dayOffset = i % 5; 
    const scheduleDate = new Date(monday);
    scheduleDate.setDate(monday.getDate() + dayOffset);
    const dateStr = scheduleDate.toISOString().split("T")[0];
    const roomVenue = rooms[i % rooms.length];

    let startTotalMin = 0;
    let endTotalMin = 0;
    let hasConflict = true;
    let attempts = 0;

    while (hasConflict && attempts < 50) {
      hasConflict = false;

      const startHour = randomInt(7, 18);
      const startMinute = Math.random() < 0.5 ? 0 : 30;

      const durationMinutes = [60, 90, 120, 150][randomInt(0, 3)];

      startTotalMin = startHour * 60 + startMinute;

      const intendedEnd = startTotalMin + durationMinutes;

      const cappedEnd = Math.min(intendedEnd, 18 * 60);

      endTotalMin = Math.max(cappedEnd, startTotalMin + 60);


      for (const existing of schedules) {
        if (existing.date === dateStr && existing.roomVenue === roomVenue) {
          const eStart = parseTimeToMins(existing.startTime);
          const eEnd = parseTimeToMins(existing.endingTime);

          if (startTotalMin < eEnd && endTotalMin > eStart) {
            hasConflict = true;
            break;
          }
        }
      }
      attempts++;
    }

    const startTime = `${pad(Math.floor(startTotalMin / 60))}:${pad(startTotalMin % 60)}`;
    const endTime = `${pad(Math.floor(endTotalMin / 60))}:${pad(endTotalMin % 60)}`;

    const scheduleId = (i + 1).toString();
    const groupIndex = i % groupNames.length;
    const instituteIndex = i % institutes.length;

   const panelists: PanelistScheduleResponseDto[] =
  i % 3 === 0
    ? [
        { scheduleId, panelistId: panelistPool[randomInt(0, panelistPool.length - 1)], panelistType: "Faculty" as PanelistType, createdAt: new Date().toISOString() },
        { scheduleId, panelistId: panelistPool[randomInt(0, panelistPool.length - 1)], panelistType: "Faculty" as PanelistType, createdAt: new Date().toISOString() },
      ]
    : [];

    schedules.push({
      scheduleId,
      scheduledBy: "admin",
      date: dateStr,
      startTime,
      endingTime: endTime,
      roomVenue,
      thesisId: mockThesisIds[i % mockThesisIds.length],
      researchGroup: {
        id: `g${i + 1}`,
        groupName: groupNames[groupIndex],
        researchTitle: researchTitles[groupIndex],
        adviserId: `adv${i + 1}`,
        leaderId: `lead${i + 1}`,
        createdAt: "2023-01-01",
        updatedAt: "2023-01-01",
        institute: institutes[instituteIndex],
        members: [],
      },
      panelists,
    });
  }

  return schedules;
}

const schedules = new Map<string, ScheduleResponseDto>();
buildSeed().forEach((s) => schedules.set(s.scheduleId, s));

// Day panels keyed by date (yyyy-mm-dd) — the rail's saved "panel for today".
const dailyPanels = new Map<string, DailyPanelResponseDto>();

// groupId → scheduleId for mock-created schedules. The live server stores
// Thesis.GroupId ↔ Schedule.GroupId; the mock keeps the same link so the
// schedulable-pending panel drops a group as soon as it is booked.
const scheduleGroupIds = new Map<string, string>();

/** True when the given research group already owns a mock schedule. */
export function hasSchedule(groupId: string): boolean {
  if (!groupId) return false;
  for (const scheduledGroupId of scheduleGroupIds.values()) {
    if (scheduledGroupId === groupId) return true;
  }
  return false;
}

/** The schedule currently linked to a research group, if any. */
export function findScheduleByGroup(groupId: string): ScheduleResponseDto | null {
  if (!groupId) return null;
  for (const [scheduleId, scheduledGroupId] of scheduleGroupIds) {
    if (scheduledGroupId !== groupId) continue;
    const schedule = schedules.get(scheduleId);
    if (schedule) return schedule;
  }
  return null;
}

export const mockScheduleService: ScheduleService = {
  async getSchedules() {
    await delay(300);
    return Array.from(schedules.values());
  },

  async getScheduleById(scheduleId: string) {
    await delay(150);
    return schedules.get(scheduleId) ?? null;
  },

 async createSchedule(dto: CreateScheduleDto) {
  await delay(300);

  // For-Revision re-booking: drop the group's current schedule in the same
  // step, mirroring ScheduleRepository.CreateScheduleAsync(replaceExisting).
  if (dto.groupId && dto.replaceExisting) {
    for (const [existingId, scheduledGroupId] of Array.from(scheduleGroupIds)) {
      if (scheduledGroupId !== dto.groupId) continue;
      schedules.delete(existingId);
      scheduleGroupIds.delete(existingId);
    }
  }

  const id = crypto.randomUUID();
  if (dto.groupId) scheduleGroupIds.set(id, dto.groupId);
  schedules.set(id, {
    scheduleId: id,
    scheduledBy: dto.scheduledBy ?? '',
    date: dto.date,
    startTime: dto.startTime,
    endingTime: dto.endingTime,
    roomVenue: dto.roomVenue,
    additionalInformation: dto.additionalInformation ?? '',
    panelists: dto.panelists.map((p) => ({ 
      scheduleId: id, 
      ...p, 
      createdAt: new Date().toISOString()  
    })),
  });
  return true;
},

  async updateSchedule(scheduleId: string, dto: UpdateScheduleDto) {
    await delay(300);
    const existing = schedules.get(scheduleId);
    if (!existing) return false;
    schedules.set(scheduleId, { ...existing, ...dto } as ScheduleResponseDto);
    return true;
  },

  async updateScheduleTimes(scheduleId: string, dto: UpdateScheduleTimesDto) {
    await delay(300);
    const existing = schedules.get(scheduleId);
    if (!existing) return false;
    schedules.set(scheduleId, { ...existing, ...dto } as ScheduleResponseDto);
    return true;
  },

  async deleteSchedule(scheduleId: string) {
    await delay(200);
    scheduleGroupIds.delete(scheduleId);
    return schedules.delete(scheduleId);
  },

  // ── Day panel (panel assigned to a whole date) ──────────────────────────
  async getDailyPanel(date: string) {
    await delay(150);
    return dailyPanels.get(date) ?? null;
  },

  async upsertDailyPanel(dto: UpsertDailyPanelDto) {
    await delay(300);
    if (!dto.date || dto.panelists.length < 3) return false;

    const panelists = dto.panelists.map((p) => ({
      panelistId: p.panelistId,
      panelistType: p.panelistType,
      role: p.role ?? null,
      panelistName: p.panelistId,
    }));

    dailyPanels.set(dto.date, { date: dto.date, panelists });

    // Mirror the server: saving a day panel also replaces the panelists on
    // every defense already booked that date.
    for (const schedule of schedules.values()) {
      if (schedule.date !== dto.date) continue;
      schedules.set(schedule.scheduleId, {
        ...schedule,
        panelists: panelists.map((p) => ({
          scheduleId: schedule.scheduleId,
          panelistId: p.panelistId,
          panelistType: p.panelistType,
          role: p.role ?? undefined,
          createdAt: new Date().toISOString(),
        })),
      });
    }
    return true;
  },

  async deleteDailyPanel(date: string) {
    await delay(200);
    // Default-only: booked defenses keep the panel they were given.
    return dailyPanels.delete(date);
  },
};