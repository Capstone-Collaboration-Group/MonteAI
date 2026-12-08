import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CreateFacultyDto,
  UpdateFacultyDto,
} from "@monteai/types";
import type { FacultyService } from "@monteai/api";
import { panelistScheduleKeys } from "../panelist-schedule/usePanelistSchedule";

export const facultyKeys = {
  all: ["faculties"] as const,
  detail: (facultyId: string) =>
    ["faculties", facultyId] as const,
};

function refreshFacultyDirectory(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: facultyKeys.all }),
    queryClient.invalidateQueries({ queryKey: panelistScheduleKeys.all }),
    queryClient.invalidateQueries({ queryKey: ["panelist-pool"] }),
  ]);
}

// Get all faculties
export function useFaculties(facultyService?: FacultyService) {
  return useQuery({
    queryKey: facultyKeys.all,
    queryFn: () => facultyService!.getFaculties(),
    enabled: !!facultyService,
    select: (data) => (Array.isArray(data) ? data : []),
  });
}

// Get faculty by id
export function useFaculty(facultyService: FacultyService, facultyId: string) {
  return useQuery({
    queryKey: facultyKeys.detail(facultyId),
    queryFn: () => facultyService.getFaculty(facultyId),
    enabled: !!facultyId,
  });
}

// Create faculty
export function useCreateFaculty(facultyService: FacultyService) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: CreateFacultyDto) =>
      facultyService.createFaculty(dto),

    onSuccess: () => refreshFacultyDirectory(queryClient),
  });
}

// Update faculty
export function useUpdateFaculty(facultyService: FacultyService) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({facultyId, dto,}: {facultyId: string; dto: UpdateFacultyDto;}) =>
      facultyService.updateFaculty(facultyId, dto),

    onSuccess: (updated) => updated ? refreshFacultyDirectory(queryClient) : undefined,
  });
}

// Delete faculty
export function useDeleteFaculty(facultyService?: FacultyService) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (facultyId: string) => {
      if (!facultyService) {
        throw new Error("Faculty service is not configured.");
      }
      return facultyService.deleteFaculty(facultyId);
    },

    onSuccess: (deleted) => deleted ? refreshFacultyDirectory(queryClient) : undefined,
  });
}
