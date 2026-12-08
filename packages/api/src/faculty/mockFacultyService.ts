// packages/api/src/faculty/mockFacultyService.ts

import type { FacultyService } from "./types";
import type {
  FacultyResponseDto,
  ManagedAccountResponseDto,
} from "@monteai/types";
import { mockAccountService, mockManagedAccounts } from "../account/mockAccountService";
import { mockPanelistAssignments } from "../panelist-schedule/mockPanelistAssignments";

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}


function buildSeed(): FacultyResponseDto[] {
  return [
    {
      id: "faculty-1",
      email: "roland.balmes@monteai.edu",
      firstName: "Roland",
      middleInitial: "A",
      lastName: "Balmes",
      suffix: "",
      role: "Faculty",
      institute: "ICS",
      isActive: true,
      createdAt: "2025-01-10T08:00:00.000Z",
      updatedAt: "2025-01-10T08:00:00.000Z",
    },
    {
      id: "faculty-2",
      email: "ana.reyes@monteai.edu",
      firstName: "Ana",
      middleInitial: "M",
      lastName: "Reyes",
      suffix: "",
      role: "Faculty",
      institute: "ITE",
      isActive: true,
      createdAt: "2025-01-12T09:00:00.000Z",
      updatedAt: "2025-01-12T09:00:00.000Z",
    },
    {
      id: "faculty-3",
      email: "carlo.santos@monteai.edu",
      firstName: "Carlo",
      middleInitial: "D",
      lastName: "Santos",
      suffix: "",
      role: "Faculty",
      institute: "ICS",
      isActive: true,
      createdAt: "2025-01-15T10:30:00.000Z",
      updatedAt: "2025-01-15T10:30:00.000Z",
    },
  ];
}

const facultiesMap = new Map<string, FacultyResponseDto>();

buildSeed().forEach((faculty) => facultiesMap.set(faculty.id, faculty));

function toFacultyProfile(account: ManagedAccountResponseDto): FacultyResponseDto {
  return {
    ...account,
    middleInitial: account.middleInitial ?? undefined,
    suffix: account.suffix ?? undefined,
    isActive: account.isActive ?? true,
    institute: account.institute ?? "",
  };
}

// Mirror the server: the same profile supplies the faculty directory and panelist pool.
export function getMockFacultyProfiles(): FacultyResponseDto[] {
  return [...facultiesMap.values(), ...mockManagedAccounts.map(toFacultyProfile)];
}

export const mockFacultyService: FacultyService = {
  async getFaculties() {
    await delay(300);
    return getMockFacultyProfiles().filter((account) => account.role === "Faculty");
  },

  async getFaculty(facultyId: string) {
    await delay(150);
    return getMockFacultyProfiles().find((account) => account.id === facultyId) ?? null;
  },

  async createFaculty(dto) {
    return toFacultyProfile(await mockAccountService.createAccount({ ...dto, role: "Faculty" }));
  },

  async updateFaculty(facultyId, dto) {
    await delay(300);

    const faculty = facultiesMap.get(facultyId);
    const managedIndex = mockManagedAccounts.findIndex((account) => account.id === facultyId);
    const managed = mockManagedAccounts[managedIndex];
    if (!faculty && !managed) return false;

    const institute = dto.institute?.trim();
    if (institute !== undefined && managed?.role === "Guest") {
      throw new Error("Guest panelists cannot be assigned to an institute.");
    }
    if (institute !== undefined && !["ICS", "IBE", "ITE"].includes(institute)) {
      throw new Error("Institute must be ICS, IBE, or ITE.");
    }
    if (dto.firstName?.trim() === "" || dto.lastName?.trim() === "") {
      throw new Error("First and last names must not be blank.");
    }
    if (dto.middleInitial && !/^[A-Za-z]$/.test(dto.middleInitial)) {
      throw new Error("Middle initial must be a single letter.");
    }

    const updates = {
      ...(dto.firstName !== undefined && { firstName: dto.firstName.trim() }),
      ...(dto.lastName !== undefined && { lastName: dto.lastName.trim() }),
      ...(dto.middleInitial !== undefined && { middleInitial: dto.middleInitial.toUpperCase() || undefined }),
      ...(dto.suffix !== undefined && { suffix: dto.suffix.trim() || undefined }),
      ...(institute !== undefined && { institute }),
      updatedAt: new Date().toISOString(),
    };
    if (faculty) facultiesMap.set(facultyId, { ...faculty, ...updates });
    else if (managed) mockManagedAccounts[managedIndex] = { ...managed, ...updates };

    return true;
  },

  async deleteFaculty(facultyId: string) {
    await delay(200);
    if ([...mockPanelistAssignments.values()].some(({ panelistId }) => panelistId === facultyId)) {
      throw new Error("This account is assigned to a defense schedule and cannot be removed.");
    }
    const removedFromMap = facultiesMap.delete(facultyId);
    // Managed panelist / guest accounts created via POST /auth/accounts live in
    // the mock account store — remove them here too.
    const managedIndex = mockManagedAccounts.findIndex(
      (account) => account.id === facultyId,
    );
    const removedFromManaged =
      managedIndex !== -1 && mockManagedAccounts.splice(managedIndex, 1)[0] !== undefined;
    return removedFromMap || removedFromManaged;
  },
};
