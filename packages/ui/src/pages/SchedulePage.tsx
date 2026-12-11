import {
  useSchedules,
  useCreateSchedule,
  useUpdateSchedule,
  useUpdateScheduleTimes,
  useDeleteSchedule,
  useUpsertDailyPanel,
  useClearDailyPanel,
  usePanelistPool,
  useSchedulableTheses,
} from "@monteai/hooks";
import type {
  ScheduleService,
  ThesisService,
  FacultyService,
  ProgramHeadService,
  AdminService,
  PanelistScheduleService,
} from "@monteai/api";
import type {
  CreateScheduleDto,
  UpdateScheduleDto,
  UpdateScheduleTimesDto,
  UpsertDailyPanelDto,
} from "@monteai/types";
import { getApiErrorMessage } from "@monteai/utils";
import { useCallback } from "react";
import {
  ScheduleCalendar,
  ScheduleCalendarSkeleton,
} from "../components/Schedule";
import { showToast } from "../components/common";

interface SchedulePageProps {
  scheduleService: ScheduleService;
  /** Enables the pending-submissions drag rail (needs GET /thesis/schedulable). */
  thesisService?: ThesisService;
  /** Uid recorded as the schedule's creator. */
  scheduledBy?: string;
  onCreateNew?: () => void;
  /** Admin/program-head: enables drag/move, resize, and the Edit action. */
  canEdit?: boolean;
  /** Member services (faculty/program-head/admin) used to load the panelist
   *  pool when the admin opens the edit form. */
  facultyService?: FacultyService;
  programHeadService?: ProgramHeadService;
  adminService?: AdminService;
  /** Preferred pool source — includes internal panelist and guest accounts. */
  panelistScheduleService?: PanelistScheduleService;
  /**
   * Opens a defense's thesis in the host app's viewer. Receives the thesis id
   * resolved server-side on the schedule; the detail panel's research title
   * becomes a link when this is supplied.
   */
  onOpenThesis?: (thesisId: string) => void;
}

export function SchedulePage({
  scheduleService,
  thesisService,
  scheduledBy,
  onCreateNew,
  canEdit = false,
  facultyService,
  programHeadService,
  adminService,
  panelistScheduleService,
  onOpenThesis,
}: SchedulePageProps) {
  const { data: schedules = [], isLoading } = useSchedules(scheduleService);
  const { mutateAsync: createSchedule } = useCreateSchedule(scheduleService);
  const { mutateAsync: updateSchedule } = useUpdateSchedule(scheduleService);
  const { mutateAsync: updateScheduleTimes } =
    useUpdateScheduleTimes(scheduleService);
  const { mutateAsync: deleteSchedule } = useDeleteSchedule(scheduleService);
  const { data: panelistPool = [] } = usePanelistPool(
    facultyService,
    programHeadService,
    adminService,
    canEdit,
    panelistScheduleService,
  );
  const {
    schedulableGroups,
    isLoading: schedulableLoading,
  } = useSchedulableTheses(thesisService, canEdit && !!thesisService);

  // ── Day panel (panel saved for a date) ───────────────────────────────────
  // Saving pushes the panel onto that date's booked defenses, so the hooks
  // invalidate the schedule list for us.
  const { mutateAsync: upsertDailyPanel } = useUpsertDailyPanel(scheduleService);
  const { mutateAsync: clearDailyPanel } = useClearDailyPanel(scheduleService);

  const handleLoadDailyPanel = useCallback(
    (date: string) => scheduleService.getDailyPanel(date),
    [scheduleService],
  );
  const handleSaveDailyPanel = useCallback(
    (dto: UpsertDailyPanelDto) => upsertDailyPanel(dto),
    [upsertDailyPanel],
  );
  const handleClearDailyPanel = useCallback(
    (date: string) => clearDailyPanel(date),
    [clearDailyPanel],
  );

  const handleCreateSchedule = async (dto: CreateScheduleDto) => {
    try {
      await createSchedule(dto);
      const dateLabel = new Date(`${dto.date}T00:00:00`).toLocaleDateString(
        "en-US",
        { weekday: "long", month: "long", day: "numeric", year: "numeric" },
      );
      showToast({
        title: dto.replaceExisting ? "Defense rescheduled" : "Defense scheduled",
        description: `${dateLabel} • ${dto.startTime} – ${dto.endingTime} • ${dto.roomVenue}`,
        type: "success",
      });
    } catch (err) {
      showToast({
        title: "Could not create the schedule",
        description: getApiErrorMessage(
          err,
          dto.replaceExisting
            ? "The new timeslot or a panelist booking conflicts with an existing schedule."
            : "The timeslot or a panelist booking conflicts with an existing schedule.",
        ),
        type: "error",
      });
      throw err;
    }
  };

  const handleUpdateSchedule = async (
    scheduleId: string,
    dto: UpdateScheduleDto,
  ) => {
    try {
      await updateSchedule({ id: scheduleId, dto });
      showToast({ title: "Schedule updated", type: "success" });
    } catch {
      showToast({
        title: "Could not update the schedule",
        type: "error",
      });
    }
  };

  const handleUpdateScheduleTimes = async (
    scheduleId: string,
    times: UpdateScheduleTimesDto,
  ) => {
    try {
      await updateScheduleTimes({ id: scheduleId, dto: times });
      showToast({ title: "Schedule updated", type: "success" });
    } catch {
      showToast({
        title: "Could not update the schedule",
        type: "error",
      });
    }
  };

  const handleDeleteSchedule = async (scheduleId: string) => {
    try {
      await deleteSchedule(scheduleId);
      showToast({ title: "Schedule deleted", type: "error" });
    } catch {
      showToast({
        title: "Could not delete the schedule",
        type: "error",
      });
    }
  };

  if (isLoading) {
    return <ScheduleCalendarSkeleton />;
  }

  return (
    <ScheduleCalendar
      schedules={schedules}
      isLoading={isLoading}
      canEdit={canEdit}
      panelistPool={panelistPool}
      onUpdateSchedule={handleUpdateSchedule}
      onUpdateScheduleTimes={handleUpdateScheduleTimes}
      onDeleteSchedule={handleDeleteSchedule}
      onCreateNew={onCreateNew}
      schedulableGroups={thesisService ? schedulableGroups : []}
      schedulableLoading={schedulableLoading}
      onCreateSchedule={thesisService ? handleCreateSchedule : undefined}
      scheduledBy={scheduledBy}
      onOpenThesis={onOpenThesis}
      // Day panel is a scheduler-only tool — read-only hosts never fetch it.
      onLoadDailyPanel={canEdit ? handleLoadDailyPanel : undefined}
      onSaveDailyPanel={canEdit ? handleSaveDailyPanel : undefined}
      onClearDailyPanel={canEdit ? handleClearDailyPanel : undefined}
    />
  );
}
