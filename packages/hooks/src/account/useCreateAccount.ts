import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CreateManagedAccountDto } from "@monteai/types";
import type { AccountService } from "@monteai/api";
import { facultyKeys } from "../faculty/useFaculty";
import { panelistScheduleKeys } from "../panelist-schedule/usePanelistSchedule";

/**
 * Creates a staff-provisioned Faculty / internal Panelist / Guest panelist
 * account and refreshes every list that can surface the new person.
 */
export function useCreateAccount(service?: AccountService) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: CreateManagedAccountDto) => {
      if (!service) {
        throw new Error("Account creation is not configured.");
      }
      return service.createAccount(dto);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: facultyKeys.all });
      queryClient.invalidateQueries({ queryKey: panelistScheduleKeys.all });
      queryClient.invalidateQueries({ queryKey: ["panelist-pool"] });
    },
  });
}
