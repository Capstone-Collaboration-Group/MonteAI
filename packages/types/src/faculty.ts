import type { CreateManagedAccountDto } from "./auth";

export type CreateFacultyDto = Omit<CreateManagedAccountDto, "role"> & {
  institute: string;
};

/** Profile-only patch for a Faculty, Panelist, or Guest account. */
export interface UpdateFacultyDto {
  firstName?: string;
  /** Send an empty string to clear the value. */
  middleInitial?: string;
  lastName?: string;
  /** Send an empty string to clear the value. */
  suffix?: string;
  institute?: string;
}

export interface FacultyResponseDto {
  id: string;
  email: string;
  firstName: string;
  middleInitial?: string;
  lastName: string;
  suffix?: string;
  role: string;
  isActive?: boolean;
  institute: string;
  createdAt: string;
  updatedAt: string;
}

export type FacultyResponseListDto = FacultyResponseDto[];
