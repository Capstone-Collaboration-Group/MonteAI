import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ScheduleService } from "@monteai/api";
import type { UpsertDailyPanelDto } from "@monteai/types";
import { scheduleKeys } from "./useSchedule";
import { thesesKeys } from "../thesis/useTheses";

/**
 * Saves a date's day panel AND pushes it onto the defenses already booked
 * that day — the schedule list is invalidated so the calendar re-renders
 * with the pushed panels instead of keeping the stale ones.
 */
export function useUpsertDailyPanel(scheduleService: ScheduleService) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (dto: UpsertDailyPanelDto) => scheduleService.upsertDailyPanel(dto),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: scheduleKeys.all });
            // The push never changes thesis status, but the schedulable rail
            // is keyed under theses — refresh it so nothing looks stale.
            queryClient.invalidateQueries({ queryKey: thesesKeys.all });
        },
    });
}

/**
 * Clears a date's default panel only — the defenses booked that day keep
 * the panel they were given, so no schedule refresh is needed.
 */
export function useClearDailyPanel(scheduleService: ScheduleService) {
    return useMutation({
        mutationFn: (date: string) => scheduleService.deleteDailyPanel(date),
    });
}
