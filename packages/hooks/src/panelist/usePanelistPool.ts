// packages/hooks/src/usePanelistPool.ts
import { useQuery } from "@tanstack/react-query";
import type {
  AdminService,
  FacultyService,
  PanelistScheduleService,
  ProgramHeadService,
} from "@monteai/api";
import type { PanelistCandidate, PanelistType } from "@monteai/types";

/** Server enum names (or mock lowercase values) → schedule-candidate type. */
function toCandidateType(value: PanelistType | string): PanelistCandidate["panelistType"] {
  const key = String(value).trim().toLowerCase();
  if (key === "programhead" || key === "program-head") return "program-head";
  if (key === "admin") return "admin";
  if (key === "panelist") return "panelist";
  if (key === "guest") return "guest";
  return "faculty";
}

export function usePanelistPool(
  facultyService?: FacultyService,
  programHeadService?: ProgramHeadService,
  adminService?: AdminService,
  enabled = true,
  panelistScheduleService?: PanelistScheduleService,
) {
  // The panelist-schedule endpoint already merges Faculty, ProgramHead, Admin
  // and the managed Panelist/Guest accounts, so prefer it when available.
  const usesPanelistEndpoint = enabled && !!panelistScheduleService;
  const canFetchLegacy =
    enabled && !!facultyService && !!programHeadService && !!adminService;

  return useQuery({
    queryKey: ["panelist-pool", usesPanelistEndpoint ? "managed" : "legacy"],
    enabled: usesPanelistEndpoint || canFetchLegacy,
    staleTime: 5 * 60 * 1000,
    retry: 1,
    queryFn: async (): Promise<PanelistCandidate[]> => {
      if (usesPanelistEndpoint) {
        const people = await panelistScheduleService!.getPanelistSchedules();
        return people.map((person) => ({
          ...person,
          panelistType: toCandidateType(person.panelistType),
        })) as PanelistCandidate[];
      }

      const [faculty, programHeads, admins] = await Promise.all([
        facultyService!.getFaculties(),
        programHeadService!.getProgramHeads(),
        // Optional source: a failure here must not discard the other two.
        adminService!.getAdmins().catch((err) => {
          console.warn("[usePanelistPool] admins unavailable, continuing without them", err);
          return [];
        }),
      ]);

      return [
        ...faculty.map((f) => ({ ...f, panelistType: "faculty" as const })),
        ...programHeads.map((p) => ({ ...p, panelistType: "program-head" as const })),
        ...admins.map((a) => ({ ...a, panelistType: "admin" as const })),
      ];
    },
  });
}
