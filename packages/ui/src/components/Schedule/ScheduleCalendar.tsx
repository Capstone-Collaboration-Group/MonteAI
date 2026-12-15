import {
  useState,
  useMemo,
  useRef,
  useEffect,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type {
  ScheduleResponseDto,
  UpdateScheduleDto,
  UpdateScheduleTimesDto,
  CreateScheduleDto,
  SchedulableThesisDto,
  PanelistCandidate,
  DailyPanelResponseDto,
  DailyPanelistDto,
  UpsertDailyPanelDto,
  PanelRole,
} from "@monteai/types";
import { getApiErrorMessage } from "@monteai/utils";
import { DefenseCard } from "./DefenseCard";
import { getInstituteChipTheme } from "./scheduleThemes";
import type { DefenseCardDragAction } from "./DefenseCard";
import { ScheduleDetailPanel } from "./ScheduleDetailPanel";
import { ScheduleEditModal } from "./ScheduleEditModal";
import { layoutDaySchedules } from "./scheduleLayout";
import {
  GRID_START_MIN,
  GRID_END_MIN,
  GRID_MIN_DURATION,
  timeToMinutes,
  minutesToTime,
  clampMinutes,
  snapToGrid,
} from "./scheduleTime";
import {
  DEFAULT_DROP_DURATION_MIN,
  SCHEDULABLE_DND_MIME,
  VENUES,
  findFirstFreeSlot,
  snapDropStart,
  toDateKey,
  toServerPanelistType,
} from "./scheduleDrop";
import {
  PendingSchedulingPanel,
  type PendingPanelist,
} from "./PendingSchedulingPanel";
import { PageLayout, Select, showToast } from "../common";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { Button } from "../Button";

type ViewType = "day" | "week" | "month";

interface ScheduleCalendarProps {
  schedules: ScheduleResponseDto[];
  isLoading?: boolean;
  onCreateNew?: () => void;
  /** Admin-only: enables drag/move + resize and the detail-panel Edit action. */
  canEdit?: boolean;
  /** Pool of candidates used by the edit modal to change panelists. */
  panelistPool?: PanelistCandidate[];
  /** Persists an update (drag/resize or edit). Return a promise to keep the card at its new spot while saving. */
  onUpdateSchedule?: (
    scheduleId: string,
    dto: UpdateScheduleDto,
  ) => void | Promise<unknown>;
  /** Persists a drag/resize by sending ONLY the new date + times. Required
   *  non-nullable payload so the date can never be written as "0001-01-01". */
  onUpdateScheduleTimes?: (
    scheduleId: string,
    times: UpdateScheduleTimesDto,
  ) => void | Promise<unknown>;
  /** Deletes a schedule. Called after the admin confirms via the detail panel. */
  onDeleteSchedule?: (
    scheduleId: string,
  ) => void | Promise<unknown>;
  /** Pending submissions (group has no schedule yet) shown in the left rail. */
  schedulableGroups?: SchedulableThesisDto[];
  /** True while the schedulable query is loading. */
  schedulableLoading?: boolean;
  /** Creates a defense from a drag-and-drop. Enables the left rail. */
  onCreateSchedule?: (dto: CreateScheduleDto) => void | Promise<unknown>;
  /** Uid recorded as the schedule's creator. */
  scheduledBy?: string;
  /**
   * Opens the defense's thesis in the app's viewer (detail panel's research
   * title). Router-agnostic: the host supplies the navigation.
   */
  onOpenThesis?: (thesisId: string) => void;
  /** ── Day panel: the defense panel saved for a date ──────────────────────
   * Loaded for the focused date on navigation and for a drop's target date on
   * demand; saving pushes the panel onto that date's already-booked defenses.
   * Omitted on read-only hosts, which hides the rail's save controls.
   */
  onLoadDailyPanel?: (date: string) => Promise<DailyPanelResponseDto | null>;
  onSaveDailyPanel?: (dto: UpsertDailyPanelDto) => Promise<unknown>;
  onClearDailyPanel?: (date: string) => Promise<unknown>;
}

const WEEKDAY_LABELS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const DRAG_THRESHOLD_PX = 4;

/** "Thu, Dec 17" for a `yyyy-mm-dd` key. */
function formatPanelDate(dateKey: string): string {
  return new Date(`${dateKey}T00:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** Any stored role (null/legacy) → one the rail can display and re-save. */
function normalizePanelRole(role?: string | null): PanelRole {
  return role === "Panel Chairperson" ||
    role === "Panel Member" ||
    role === "Capstone Adviser"
    ? role
    : "Panel Member";
}

/** A server day-panel entry → the rail's row shape. */
function dayPanelistToPending(entry: DailyPanelistDto): PendingPanelist {
  return {
    id: entry.panelistId,
    label: entry.panelistName || entry.panelistId,
    type: entry.panelistType,
    panelRole: normalizePanelRole(entry.role),
  };
}

interface DragPreview {
  scheduleId: string;
  date: string;
  startTime: string;
  endingTime: string;
}

interface ActiveDrag {
  schedule: ScheduleResponseDto;
  kind: DefenseCardDragAction;
  downX: number;
  downY: number;
  downMin: number; // absolute minutes at the pointer when the drag began
  startMin: number;
  endMin: number;
  durationMin: number;
  date: string;
  moved: boolean;
}

export function ScheduleCalendar({
  schedules,
  isLoading,
  onCreateNew,
  canEdit = false,
  panelistPool = [],
  onUpdateSchedule,
  onUpdateScheduleTimes,
  onDeleteSchedule,
  schedulableGroups = [],
  schedulableLoading = false,
  onCreateSchedule,
  scheduledBy = "",
  onOpenThesis,
  onLoadDailyPanel,
  onSaveDailyPanel,
  onClearDailyPanel,
}: ScheduleCalendarProps) {
  const [view, setView] = useState<ViewType>("week");
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedSchedule, setSelectedSchedule] =
    useState<ScheduleResponseDto | null>(null);
  const [selectedRoom, setSelectedRoom] = useState("");
  const [editingSchedule, setEditingSchedule] =
    useState<ScheduleResponseDto | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);
  const [pendingPanelists, setPendingPanelists] = useState<PendingPanelist[]>([]);
  // Which day/week-column/month-cell is currently under a dragged group.
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  // A For-Revision group that already owns a defense: the drop is staged here
  // and only replaces the existing booking after the admin confirms.
  const [replaceTarget, setReplaceTarget] = useState<{
    dto: CreateScheduleDto;
    group: SchedulableThesisDto;
  } | null>(null);

  const dragRef = useRef<ActiveDrag | null>(null);
  const previewRef = useRef<DragPreview | null>(null);
  const suppressClickRef = useRef(false);
  const removeListenersRef = useRef<(() => void) | null>(null);
  const dayAreaRef = useRef<HTMLDivElement | null>(null);
  const weekAreaRef = useRef<HTMLDivElement | null>(null);

  const editable = canEdit && (!!onUpdateSchedule || !!onUpdateScheduleTimes);

  // The left rail is a scheduler-only tool; it needs a create handler.
  const showPendingPanel = canEdit && !!onCreateSchedule;
  const pendingPanelValid =
    pendingPanelists.length >= 3 &&
    pendingPanelists.filter((p) => p.panelRole === "Panel Chairperson").length === 1;

  // ── Day panel: the panel saved for a date ────────────────────────────────
  // The cache lives in a ref so fetching ANOTHER date's panel (during a drop)
  // never re-runs the load effect and wipes the rail's unsaved edits. The
  // callbacks are read through refs for the same reason.
  const dayPanelsRef = useRef(new Map<string, DailyPanelResponseDto | null>());
  const currentDateRef = useRef(currentDate);
  const loadDailyPanelRef = useRef(onLoadDailyPanel);
  const [focusedPanel, setFocusedPanel] = useState<{
    date: string;
    panel: DailyPanelResponseDto | null;
    loading: boolean;
  }>({ date: "", panel: null, loading: false });

  useEffect(() => {
    loadDailyPanelRef.current = onLoadDailyPanel;
  });
  useEffect(() => {
    currentDateRef.current = currentDate;
  }, [currentDate]);

  const panelDateKey = toDateKey(currentDate);
  const savedPanel =
    focusedPanel.date === panelDateKey ? focusedPanel.panel : null;

  const panelDirty = useMemo(() => {
    if (!savedPanel) return false;
    const saved = new Map(
      savedPanel.panelists.map((p) => [
        p.panelistId.toLowerCase(),
        normalizePanelRole(p.role),
      ]),
    );
    if (saved.size !== pendingPanelists.length) return true;
    return pendingPanelists.some(
      (p) => saved.get(p.id.toLowerCase()) !== p.panelRole,
    );
  }, [savedPanel, pendingPanelists]);

  const dailyPanelState: "loading" | "saved" | "dirty" | "none" =
    focusedPanel.date !== panelDateKey || focusedPanel.loading
      ? "loading"
      : savedPanel
        ? panelDirty
          ? "dirty"
          : "saved"
        : "none";

  // Load — and adopt into the rail — the saved panel whenever the focused
  // date changes. Only a day switch may replace the rail's selection, so a
  // background refetch can never clobber unsaved edits.
  useEffect(() => {
    const load = loadDailyPanelRef.current;
    if (!load) {
      setFocusedPanel({ date: "", panel: null, loading: false });
      return;
    }

    const key = toDateKey(currentDate);
    const adopt = (panel: DailyPanelResponseDto | null) => {
      setFocusedPanel({ date: key, panel, loading: false });
      if (panel) setPendingPanelists(panel.panelists.map(dayPanelistToPending));
    };

    const cached = dayPanelsRef.current.get(key);
    if (cached !== undefined) {
      adopt(cached);
      return;
    }

    let cancelled = false;
    setFocusedPanel({ date: key, panel: null, loading: true });
    void (async () => {
      let panel: DailyPanelResponseDto | null;
      try {
        panel = (await load(key)) ?? null;
      } catch {
        panel = null;
      }
      dayPanelsRef.current.set(key, panel);
      if (!cancelled) adopt(panel);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the day, not the Date object; callbacks come from refs.
  }, [panelDateKey]);

  const handleSaveDayPanel = async () => {
    if (!onSaveDailyPanel || !pendingPanelValid) return;
    const key = panelDateKey;
    try {
      await onSaveDailyPanel({
        date: key,
        assignedBy: scheduledBy,
        panelists: pendingPanelists.map((p) => ({
          panelistId: p.id,
          panelistType: toServerPanelistType(p.type),
          role: p.panelRole,
        })),
      });
      // Reflect the save immediately so the rail flips to "Saved" without
      // waiting on the push round-trip; the labels come from the rail's own
      // panelist pool, so they are already display names.
      const saved: DailyPanelResponseDto = {
        date: key,
        panelists: pendingPanelists.map((p) => ({
          panelistId: p.id,
          panelistType: toServerPanelistType(p.type),
          role: p.panelRole,
          panelistName: p.label,
        })),
      };
      dayPanelsRef.current.set(key, saved);
      setFocusedPanel({ date: key, panel: saved, loading: false });
      showToast({
        title: "Panel saved for this day",
        description: `${formatPanelDate(key)} — defenses already booked on that date now use it.`,
        type: "success",
      });
    } catch (err) {
      showToast({
        title: "Could not save the day panel",
        description: getApiErrorMessage(
          err,
          "The panel needs at least 3 panelists, no duplicates, and exactly one Panel Chairperson.",
        ),
        type: "error",
      });
    }
  };

  const handleClearDayPanel = async () => {
    if (!onClearDailyPanel || !savedPanel) return;
    const key = panelDateKey;
    try {
      await onClearDailyPanel(key);
      dayPanelsRef.current.set(key, null);
      setFocusedPanel({ date: key, panel: null, loading: false });
      showToast({
        title: "Day panel cleared",
        description: "Defenses already booked on that date keep their panel.",
        type: "success",
      });
    } catch (err) {
      showToast({
        title: "Could not clear the day panel",
        description: getApiErrorMessage(err, "Please try again later."),
        type: "error",
      });
    }
  };

  /** The panel a drop on `dateKey` books with: the rail for the focused day,
   *  otherwise that date's saved day panel (falling back to the rail when the
   *  date has none). */
  const resolveDropPanelists = async (
    dateKey: string,
  ): Promise<PendingPanelist[]> => {
    if (dateKey === panelDateKey) return pendingPanelists;
    const load = loadDailyPanelRef.current;
    if (!load) return pendingPanelists;

    let panel = dayPanelsRef.current.get(dateKey);
    if (panel === undefined) {
      try {
        panel = (await load(dateKey)) ?? null;
      } catch {
        panel = null;
      }
      dayPanelsRef.current.set(dateKey, panel);
    }
    return panel ? panel.panelists.map(dayPanelistToPending) : pendingPanelists;
  };

  // ── Rooms (data rooms first, then the canonical venue list) ───────────────
  const availableRooms = useMemo(() => {
    const dataRooms = Array.from(
      new Set(schedules.map((s) => s.roomVenue).filter(Boolean)),
    ).sort();
    if (!showPendingPanel) return dataRooms;
    // Drops must be able to target a room that has never hosted a defense yet —
    // otherwise the new card would be filtered out by `effectiveRoom`.
    return [...dataRooms, ...VENUES.filter((v) => !dataRooms.includes(v))];
  }, [schedules, showPendingPanel]);

  const roomOptions = useMemo(
    () =>
      availableRooms.map((room) => ({
        label: room,
        value: room,
      })),
    [availableRooms],
  );

  // Default to the first room fetched from the server. Falls back gracefully
  // while the list is empty/loading and whenever the chosen room disappears.
  const effectiveRoom = roomOptions.some((o) => o.value === selectedRoom)
    ? selectedRoom
    : (roomOptions[0]?.value ?? "");

  const filteredSchedules = useMemo(() => {
    if (!effectiveRoom) return schedules;
    return schedules.filter((s) => s.roomVenue === effectiveRoom);
  }, [schedules, effectiveRoom]);

  // While a drag/resize preview is active, swap the original card for the
  // in-flight copy so the calendar re-lays out live (Google Calendar feel).
  const displayedSchedules = useMemo<ScheduleResponseDto[]>(() => {
    if (!dragPreview) return filteredSchedules;
    const base = filteredSchedules.find(
      (s) => s.scheduleId === dragPreview.scheduleId,
    );
    if (!base) return filteredSchedules;
    const preview: ScheduleResponseDto = {
      ...base,
      date: dragPreview.date,
      startTime: dragPreview.startTime,
      endingTime: dragPreview.endingTime,
    };
    return [
      ...filteredSchedules.filter(
        (s) => s.scheduleId !== dragPreview.scheduleId,
      ),
      preview,
    ];
  }, [filteredSchedules, dragPreview]);

  const getSchedulesForDate = (date: Date) =>
    displayedSchedules.filter(
      (s) => new Date(s.date).toDateString() === date.toDateString(),
    );

  const getWeekDates = (date: Date) => {
    const curr = new Date(date);
    const day = curr.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(curr);
    monday.setDate(curr.getDate() + diffToMonday);

    const week = [];
    for (let i = 0; i < 6; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      week.push(d);
    }
    return week;
  };

  const weekDates = getWeekDates(new Date(currentDate));
  const weekRangeLabel = `${weekDates[0].toLocaleDateString("en-US", { month: "short", day: "numeric" })} - ${weekDates[5].toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${weekDates[0].getFullYear()}`;

  const singleDayLabel = currentDate.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const monthLabel = currentDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const headerDateText = view === "day" ? singleDayLabel : view === "month" ? monthLabel : weekRangeLabel;

  const schedulesByDay = (dayIndex: number) => getSchedulesForDate(weekDates[dayIndex]);

  const monthGridWeeks = useMemo(() => {
    if (view !== "month") return [];

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startOffset = firstOfMonth.getDay();

    const cells: (Date | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
    while (cells.length % 7 !== 0) cells.push(null);

    const weeks: (Date | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return weeks;
  }, [view, currentDate]);

  const shiftWeek = (delta: number) => {
    const newDate = new Date(currentDate);
    newDate.setDate(newDate.getDate() + delta * 7);
    setCurrentDate(newDate);
  };

  const shiftDay = (delta: number) => {
    const newDate = new Date(currentDate);
    newDate.setDate(newDate.getDate() + delta);
    setCurrentDate(newDate);
  };

  const shiftMonth = (delta: number) => {
    const newDate = new Date(currentDate);
    newDate.setDate(1);
    newDate.setMonth(newDate.getMonth() + delta);
    setCurrentDate(newDate);
  };

  const goToPrevious = () => {
    if (view === "day") shiftDay(-1);
    else if (view === "month") shiftMonth(-1);
    else shiftWeek(-1);
  };

  const goToNext = () => {
    if (view === "day") shiftDay(1);
    else if (view === "month") shiftMonth(1);
    else shiftWeek(1);
  };

  const dayLabels = ["MON", "TUE", "WED", "THU", "FRI", "SAT"];

  const hours = Array.from({ length: 12 }, (_, i) => {
    const hour = 7 + i;
    const ampm = hour >= 12 ? "PM" : "AM";
    const displayHour = hour > 12 ? hour - 12 : hour;
    return `${displayHour} ${ampm}`;
  });

  // ── Drag / resize gestures (day & week views) ──────────────────────────────

  const getAreaElement = () => (view === "week" ? weekAreaRef.current : dayAreaRef.current);

  const detachMoveUpListeners = () => {
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerUp);
  };

  // Unmount safety — detaches whichever listener set is currently registered.
  useEffect(
    () => () => {
      removeListenersRef.current?.();
      removeListenersRef.current = null;
    },
    [],
  );

  // A native drag can end outside any drop zone (Esc, drop on the rail) —
  // clear the highlight instead of leaving a column tinted.
  useEffect(() => {
    const clearDropTarget = () => setDropTarget(null);
    window.addEventListener("dragend", clearDropTarget);
    return () => window.removeEventListener("dragend", clearDropTarget);
  }, []);

  const commitDrag = async (drag: ActiveDrag, preview: DragPreview) => {
    // Drag/resize only ever changes date + times. Send the FULL timespec
    // (never a partial object) through the dedicated endpoint so the server
    // always receives a concrete date — it can't default to 0001-01-01.
    const times: UpdateScheduleTimesDto = {
      date: preview.date,
      startTime: preview.startTime,
      endingTime: preview.endingTime,
    };
    try {
      if (onUpdateScheduleTimes) {
        await onUpdateScheduleTimes(preview.scheduleId, times);
      } else {
        const changed: UpdateScheduleDto = {};
        if (preview.date !== drag.date) changed.date = preview.date;
        if (preview.startTime !== drag.schedule.startTime)
          changed.startTime = preview.startTime;
        if (preview.endingTime !== drag.schedule.endingTime)
          changed.endingTime = preview.endingTime;
        if (Object.keys(changed).length > 0) {
          await onUpdateSchedule?.(preview.scheduleId, changed);
        }
      }
    } catch {
      // Error handling (toast + rollback) is owned by the page mutation.
    }
  };

  const handlePointerMove = (event: globalThis.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const area = getAreaElement();
    if (!area) return;

    const dx = event.clientX - drag.downX;
    const dy = event.clientY - drag.downY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;

    drag.moved = true;
    suppressClickRef.current = true;

    const rect = area.getBoundingClientRect();
    const pointerY = event.clientY - rect.top; // 1px ≈ 1 min from 07:00
    const pointerMin = GRID_START_MIN + pointerY;

    let nextStartMin = drag.startMin;
    let nextEndMin = drag.endMin;
    let nextDate = drag.date;

    if (drag.kind === "resize-end") {
      nextEndMin = clampMinutes(
        snapToGrid(pointerMin),
        drag.startMin + GRID_MIN_DURATION,
        GRID_END_MIN,
      );
    } else if (drag.kind === "resize-start") {
      nextStartMin = clampMinutes(
        snapToGrid(pointerMin),
        GRID_START_MIN,
        drag.endMin - GRID_MIN_DURATION,
      );
    } else {
      // move — vertical delta moves the whole block, keeping its duration
      const deltaMin = pointerMin - drag.downMin;
      nextStartMin = clampMinutes(
        snapToGrid(drag.startMin + deltaMin),
        GRID_START_MIN,
        GRID_END_MIN - drag.durationMin,
      );
      nextEndMin = nextStartMin + drag.durationMin;

      // Horizontal drag changes the day (week view only)
      if (view === "week") {
        const colWidth = rect.width / 6;
        const colX = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
        const dayIndex = Math.min(5, Math.floor(colX / colWidth));
        nextDate = toDateKey(weekDates[dayIndex]);
      }
    }

    const preview: DragPreview = {
      scheduleId: drag.schedule.scheduleId,
      date: nextDate,
      startTime: minutesToTime(nextStartMin),
      endingTime: minutesToTime(nextEndMin),
    };
    previewRef.current = preview;
    setDragPreview(preview);
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    const preview = previewRef.current;
    // Detach the gesture listeners but keep the click-suppression capture
    // registered — the click event is dispatched right after pointerup and
    // removes itself. That prevents a drag from also opening the detail panel.
    detachMoveUpListeners();
    dragRef.current = null;

    if (drag?.moved && preview) {
      // Keep the card at its preview spot until the optimistic save settles,
      // then drop the local override and let the (already-updated) props win.
      void (async () => {
        await commitDrag(drag, preview);
        setDragPreview(null);
        previewRef.current = null;
      })();
    } else {
      setDragPreview(null);
      previewRef.current = null;
    }
  };

  const handleSuppressClick = (event: MouseEvent) => {
    const shouldSuppress = suppressClickRef.current;
    suppressClickRef.current = false;
    window.removeEventListener("click", handleSuppressClick, true);
    if (shouldSuppress) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const beginDrag = (
    event: ReactPointerEvent,
    schedule: ScheduleResponseDto,
    kind: DefenseCardDragAction,
  ) => {
    if (!editable) return;
    if (view === "month") return;
    event.preventDefault();

    const area = getAreaElement();
    const rect = area?.getBoundingClientRect();
    if (!rect) return;

    const startMin = timeToMinutes(schedule.startTime);
    const endMin = timeToMinutes(schedule.endingTime);
    const downMin = GRID_START_MIN + (event.clientY - rect.top);

    dragRef.current = {
      schedule,
      kind,
      downX: event.clientX,
      downY: event.clientY,
      downMin,
      startMin,
      endMin,
      durationMin: Math.max(GRID_MIN_DURATION, endMin - startMin),
      date: schedule.date,
      moved: false,
    };
    suppressClickRef.current = false;

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    window.addEventListener("click", handleSuppressClick, true);
    removeListenersRef.current = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      window.removeEventListener("click", handleSuppressClick, true);
    };
  };

  // ── Cross-element drag-and-drop (pending panel → calendar) ────────────────

  const canAcceptDrop = showPendingPanel && pendingPanelValid && !!effectiveRoom;

  const isSchedulableDrag = (event: ReactDragEvent<HTMLElement>) =>
    event.dataTransfer.types.includes(SCHEDULABLE_DND_MIME);

  const readSchedulableDrag = (
    event: ReactDragEvent<HTMLElement>,
  ): { groupId: string; thesisId?: string } | null => {
    const raw =
      event.dataTransfer.getData(SCHEDULABLE_DND_MIME) ||
      event.dataTransfer.getData("text/plain");
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { groupId?: string; thesisId?: string };
      if (parsed?.groupId) return { groupId: parsed.groupId, thesisId: parsed.thesisId };
    } catch {
      // Plain-text payload — treat it as the group id.
    }
    return { groupId: raw };
  };

  const handleDrop = async (
    event: ReactDragEvent<HTMLElement>,
    dateKey: string,
    pointerStartMin?: number,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setDropTarget(null);
    if (!canAcceptDrop || !onCreateSchedule) return;

    const dragged = readSchedulableDrag(event);
    const group = dragged
      ? schedulableGroups.find((g) => g.groupId === dragged.groupId)
      : undefined;
    if (!group) return;

    // Day/week use the cursor position; month (no time axis) auto-picks the
    // first free 2-hour window in the chosen room. A re-schedule must ignore
    // the booking it replaces, or its own slot would count as "busy".
    const slotSchedules = group.existingScheduleId
      ? schedules.filter((s) => s.scheduleId !== group.existingScheduleId)
      : schedules;
    const startMin =
      pointerStartMin ??
      findFirstFreeSlot(
        slotSchedules,
        effectiveRoom,
        pendingPanelists.map((p) => p.id),
        dateKey,
      );
    if (startMin === null) {
      showToast({
        title: "No free slot",
        description: `No 2-hour window is free in ${effectiveRoom} on that day.`,
        type: "error",
      });
      return;
    }

    // The target date's saved day panel wins over the rail's selection.
    const dropPanelists = await resolveDropPanelists(dateKey);

    const dto: CreateScheduleDto = {
      scheduledBy,
      groupId: group.groupId,
      date: dateKey,
      startTime: minutesToTime(startMin),
      endingTime: minutesToTime(startMin + DEFAULT_DROP_DURATION_MIN),
      roomVenue: effectiveRoom,
      panelists: dropPanelists.map((p) => ({
        panelistId: p.id,
        panelistType: toServerPanelistType(p.type),
        role: p.panelRole,
      })),
    };

    try {
      // DORMANT today: the rail only returns unbooked Pending groups, so
      // existingScheduleId is never set. Kept for For-Revision re-scheduling —
      // an already-booked group needs explicit confirmation before its defense
      // is replaced.
      if (group.existingScheduleId) {
        setReplaceTarget({ dto: { ...dto, replaceExisting: true }, group });
        return;
      }
      await onCreateSchedule(dto);
    } catch {
      // Toast + retry semantics live in the page mutation.
    }
  };

  const handleDragOver = (
    event: ReactDragEvent<HTMLElement>,
    targetKey: string,
  ) => {
    if (!canAcceptDrop || !isSchedulableDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    if (dropTarget !== targetKey) setDropTarget(targetKey);
  };

  const handleDragLeave = (event: ReactDragEvent<HTMLElement>) => {
    // Ignore child-to-child moves so the highlight doesn't flicker.
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDropTarget(null);
  };

  return (
    <PageLayout direction="row" className="w-full !bg-surface overflow-hidden">
      {showPendingPanel && (
        <PendingSchedulingPanel
          groups={schedulableGroups}
          isLoading={schedulableLoading}
          canEdit={canEdit}
          room={effectiveRoom}
          roomOptions={availableRooms}
          onRoomChange={setSelectedRoom}
          panelistPool={panelistPool}
          panelists={pendingPanelists}
          onPanelistsChange={setPendingPanelists}
          panelDateLabel={formatPanelDate(panelDateKey)}
          dailyPanelState={dailyPanelState}
          onSavePanel={() => void handleSaveDayPanel()}
          onClearPanel={() => void handleClearDayPanel()}
          canSavePanel={pendingPanelValid}
        />
      )}

      <main className="flex-1 min-w-0 flex flex-col h-full">
        <header className="relative z-25 flex shrink-0 flex-col gap-3 border-b border-outline-variant bg-surface px-3 py-3 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-4">
            <h2 className="text-lg font-headline-sm text-on-surface sm:text-headline-sm">Defense Schedule</h2>
            <div className="flex shrink-0 overflow-hidden rounded-lg border border-outline-variant">
              {(["day", "week", "month"] as ViewType[]).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`px-2.5 py-1.5 text-xs font-label-md capitalize transition-colors sm:px-4 sm:text-label-md ${view === v
                      ? "bg-primary text-white"
                      : "bg-surface-container-high text-on-surface hover:bg-surface-container"
                    }`}
                >
                  {v}
                </button>
              ))}
            </div>

            {!showPendingPanel && (
              <div className="relative z-50 w-full sm:w-40">
                <Select
                  options={roomOptions}
                  value={effectiveRoom}
                  onChange={setSelectedRoom}
                  className="bg-surface-container-high rounded-lg"
                />
              </div>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 sm:gap-4 md:justify-end">
            <span className="min-w-0 flex-1 text-xs text-on-surface-variant sm:text-body-md md:flex-none">
              {headerDateText}
            </span>

            <Button
              variant="ghost"
              onClick={() => setCurrentDate(new Date())}
              className="!px-3 !py-1.5 text-sm border border-outline-variant"
            >
              Today
            </Button>

            <div className="flex border border-outline-variant rounded-lg overflow-hidden">
              <Button
                variant="ghost"
                onClick={goToPrevious}
                className="!p-1.5 !rounded-none"
              >
                <ChevronLeft className="w-5 h-5" />
              </Button>

              <Button
                variant="ghost"
                onClick={goToNext}
                className="!p-1.5 !rounded-none border-l border-outline-variant"
              >
                <ChevronRight className="w-5 h-5" />
              </Button>
            </div>
          </div>
        </header>

        <div className="relative min-h-0 flex-1 overflow-auto custom-scrollbar">
          {isLoading ? (
            <p className="p-6 text-sm text-on-surface-variant">Loading schedule…</p>
          ) : view === "day" ? (
            <>
              <div className="grid grid-cols-[80px_1fr] border-b border-outline-variant sticky top-0 bg-surface z-20">
                <div className="p-4 border-r border-outline-variant flex items-center">
                  <p className="text-label-sm font-label-sm text-outline">Time</p>
                </div>
                <div className="flex items-center justify-center gap-3 p-4">
                  <button
                    onClick={() => shiftDay(-1)}
                    className="p-1 rounded hover:bg-surface-container-high transition-colors"
                    aria-label="Previous day"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <p className="text-headline-sm font-headline-sm text-on-surface">{singleDayLabel}</p>
                  <button
                    onClick={() => shiftDay(1)}
                    className="p-1 rounded hover:bg-surface-container-high transition-colors"
                    aria-label="Next day"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="relative">
                <div className="grid grid-cols-[80px_1fr]">
                  <div className="col-span-1 border-r border-outline-variant bg-surface z-10">
                    {hours.map((hour) => (
                      <div key={hour} className="time-row relative border-t border-outline-variant/40 first:border-t-0">
                        <span className="absolute top-1 right-2 text-xs font-medium text-on-surface-variant">
                          {hour}
                        </span>
                        <div className="absolute top-[30px] w-full border-t border-dashed border-outline-variant/30" />
                      </div>
                    ))}
                  </div>

                  <div
                    ref={dayAreaRef}
                    onDragOver={(e) => handleDragOver(e, "day")}
                    onDragLeave={handleDragLeave}
                    onDrop={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      void handleDrop(
                        e,
                        toDateKey(currentDate),
                        snapDropStart(e.clientY, rect),
                      );
                    }}
                    className={`relative ${
                      dropTarget === "day" && canAcceptDrop
                        ? "bg-primary/5 ring-1 ring-inset ring-primary/30"
                        : ""
                    }`}
                    style={{ height: `${hours.length * 60}px` }}
                  >
                    <div className="absolute inset-0 z-0 flex flex-col pointer-events-none">
                      {hours.map((_, i) => (
                        <div key={i} className="h-[60px] w-full border-t border-outline-variant/40 first:border-t-0 relative">
                          <div className="absolute top-[30px] w-full border-t border-dashed border-outline-variant/30" />
                        </div>
                      ))}
                    </div>

                    <div className="absolute inset-0 z-10">
                      {layoutDaySchedules(getSchedulesForDate(currentDate)).map(({ schedule, col, totalCols }) => (
                        <DefenseCard
                          key={schedule.scheduleId}
                          schedule={schedule}
                          isActive={selectedSchedule?.scheduleId === schedule.scheduleId}
                          onClick={() => setSelectedSchedule(schedule)}
                          col={col}
                          totalCols={totalCols}
                          canEdit={editable}
                          onDragStart={(e, action) => beginDrag(e, schedule, action)}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : view === "month" ? (
            <div className="min-w-[700px] p-4">
              <div className="flex items-center justify-center gap-3 py-3">
                <button
                  onClick={() => shiftMonth(-1)}
                  className="p-1 rounded hover:bg-surface-container-high transition-colors"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <p className="text-headline-sm font-headline-sm text-on-surface">{monthLabel}</p>
                <button
                  onClick={() => shiftMonth(1)}
                  className="p-1 rounded hover:bg-surface-container-high transition-colors"
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 border border-outline-variant rounded-t-lg overflow-hidden">
                {WEEKDAY_LABELS.map((label) => (
                  <div
                    key={label}
                    className="p-3 text-center border-r border-outline-variant last:border-r-0 bg-surface-container-high"
                  >
                    <p className="text-label-sm font-label-sm text-outline">{label}</p>
                  </div>
                ))}
              </div>

              <div className="border-l border-r border-b border-outline-variant rounded-b-lg overflow-hidden">
                {monthGridWeeks.map((week, weekIndex) => (
                  <div key={weekIndex} className="grid grid-cols-7">
                    {week.map((date, dayIndex) => {
                      const daySchedules = date ? getSchedulesForDate(date) : [];
                      const isToday = date ? date.toDateString() === new Date().toDateString() : false;
                      const hasSchedule = daySchedules.length > 0;
                      const targetKey = date ? `month-${toDateKey(date)}` : null;

                      return (
                        <div
                          key={dayIndex}
                          onClick={() => {
                            if (!date) return;
                            if (!hasSchedule) {
                              setView("day");
                              setCurrentDate(date);
                            }
                          }}
                          onDragOver={(e) => {
                            if (targetKey) handleDragOver(e, targetKey);
                          }}
                          onDragLeave={handleDragLeave}
                          onDrop={(e) => {
                            if (!date) return;
                            void handleDrop(e, toDateKey(date));
                          }}
                          className={`min-h-[100px] p-2 border-r border-t border-outline-variant last:border-r-0 ${
                            date ? "cursor-pointer hover:bg-surface-container-high" : "bg-surface-container-low/40"
                          } ${
                            targetKey && dropTarget === targetKey && canAcceptDrop
                              ? "bg-primary/5 ring-2 ring-inset ring-primary/40"
                              : ""
                          }`}
                        >
                          {date && (
                            <>
                              <p
                                className={`text-label-md font-label-md mb-1 ${
                                  isToday ? "text-primary font-bold" : "text-on-surface"
                                }`}
                              >
                                {date.getDate()}
                              </p>

                              {hasSchedule && (
                                <div className="space-y-1">
                                  {daySchedules.slice(0, 3).map((schedule) => (
                                    <button
                                      key={schedule.scheduleId}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedSchedule(schedule);
                                      }}
                                      className={getInstituteChipTheme(
                                        schedule.researchGroup?.institute,
                                        selectedSchedule?.scheduleId === schedule.scheduleId
                                      )}
                                    >
                                      {schedule.researchGroup?.groupName && (
                                        <span className="block font-semibold truncate">
                                          {schedule.researchGroup.groupName}
                                        </span>
                                      )}
                                      {schedule.roomVenue && (
                                        <span className="block truncate opacity-80">
                                          {schedule.roomVenue}
                                        </span>
                                      )}
                                    </button>
                                  ))}

                                  {daySchedules.length > 3 && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setView("day");
                                        setCurrentDate(date);
                                      }}
                                      className="w-full text-left text-[11px] text-on-surface-variant px-2 hover:underline"
                                    >
                                      +{daySchedules.length - 3} more
                                    </button>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="schedule-grid border-b border-outline-variant sticky top-0 bg-surface z-20 text-center">
                <div className="p-4 border-r border-outline-variant" />
                {dayLabels.map((day, idx) => {
                  const date = weekDates[idx];
                  const isToday = date.toDateString() === new Date().toDateString();
                  return (
                    <div key={day} className="p-4 border-r border-outline-variant">
                      <p className={`text-label-sm font-label-sm ${isToday ? "text-primary" : "text-outline"}`}>
                        {day}
                      </p>
                      <p className={`text-headline-sm font-headline-sm ${isToday ? "text-primary" : ""}`}>
                        {date.getDate()}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="relative">
                <div className="schedule-grid">

                  <div className="col-span-1 border-r border-outline-variant bg-surface z-10">
                    {hours.map((hour) => (
                      <div key={hour} className="time-row relative border-t border-outline-variant/40 first:border-t-0">
                        <span className="absolute top-1 right-2 text-xs font-medium text-on-surface-variant">
                          {hour}
                        </span>
                        <div className="absolute top-[30px] w-full border-t border-dashed border-outline-variant/30" />
                      </div>
                    ))}
                  </div>

                  <div
                    ref={weekAreaRef}
                    className="col-span-6 relative"
                    style={{ height: `${hours.length * 60}px` }}
                  >
                    <div className="absolute inset-0 z-0 flex flex-col pointer-events-none">
                      {hours.map((_, i) => (
                        <div key={i} className="h-[60px] w-full border-t border-outline-variant/40 first:border-t-0 relative">
                          <div className="absolute top-[30px] w-full border-t border-dashed border-outline-variant/30" />
                        </div>
                      ))}
                    </div>

                    <div className="absolute inset-0 z-10 grid grid-cols-6 h-full">
                      {Array.from({ length: 6 }).map((_, dayIdx) => {
                        const laidOut = layoutDaySchedules(schedulesByDay(dayIdx));
                        const targetKey = `week-${dayIdx}`;
                        return (
                          <div
                            key={dayIdx}
                            onDragOver={(e) => handleDragOver(e, targetKey)}
                            onDragLeave={handleDragLeave}
                            onDrop={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              void handleDrop(
                                e,
                                toDateKey(weekDates[dayIdx]),
                                snapDropStart(e.clientY, rect),
                              );
                            }}
                            className={`relative border-r border-outline-variant last:border-r-0 ${
                              dropTarget === targetKey && canAcceptDrop
                                ? "bg-primary/5 ring-1 ring-inset ring-primary/30"
                                : ""
                            }`}
                          >
                            {laidOut.map(({ schedule, col, totalCols }) => (
                              <DefenseCard
                                key={schedule.scheduleId}
                                schedule={schedule}
                                isActive={selectedSchedule?.scheduleId === schedule.scheduleId}
                                onClick={() => setSelectedSchedule(schedule)}
                                col={col}
                                totalCols={totalCols}
                                canEdit={editable}
                                onDragStart={(e, action) => beginDrag(e, schedule, action)}
                              />
                            ))}
                          </div>
                        );
                      })}
                    </div>

                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      <ScheduleDetailPanel
        schedule={selectedSchedule}
        canEdit={canEdit}
        onClose={() => setSelectedSchedule(null)}
        onEdit={(schedule) => setEditingSchedule(schedule)}
        canDelete={canEdit && !!onDeleteSchedule}
        onDelete={(schedule) => {
          void onDeleteSchedule?.(schedule.scheduleId);
          setSelectedSchedule(null);
        }}
        onOpenThesis={onOpenThesis}
      />

      <ScheduleEditModal
        key={editingSchedule?.scheduleId ?? "none"}
        schedule={editingSchedule}
        isOpen={editingSchedule !== null}
        rooms={availableRooms}
        panelistPool={panelistPool}
        onClose={() => setEditingSchedule(null)}
        onConfirm={(dto) => {
          if (!editingSchedule) return;
          void onUpdateSchedule?.(editingSchedule.scheduleId, dto);
          setEditingSchedule(null);
        }}
      />

      {onCreateNew && (
        <Button
          onClick={onCreateNew}
          className="fixed bottom-8 right-8 z-50 flex h-14 w-14 items-center justify-center !p-0 !rounded-full !bg-status-defense text-white shadow-2xl !transition-all hover:scale-110"
        >
          <Plus className="h-8 w-8" strokeWidth={2} />
        </Button>
      )}

      <ConfirmDialog
        open={!!replaceTarget}
        title="Replace the existing defense?"
        description={
          replaceTarget
            ? `${replaceTarget.group.groupName || "This group"} already has a defense scheduled${
                replaceTarget.group.existingScheduleDate
                  ? ` on ${new Date(
                      `${replaceTarget.group.existingScheduleDate}T00:00:00`,
                    ).toLocaleDateString("en-US", {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    })} at ${replaceTarget.group.existingScheduleStartTime ?? ""}${
                      replaceTarget.group.existingScheduleRoom
                        ? ` (${replaceTarget.group.existingScheduleRoom})`
                        : ""
                    }`
                  : ""
              }. Continuing replaces that booking with the one you just dropped.`
            : undefined
        }
        confirmLabel="Replace schedule"
        cancelLabel="Keep existing"
        variant="warning"
        onCancel={() => setReplaceTarget(null)}
        onConfirm={() => {
          const target = replaceTarget;
          setReplaceTarget(null);
          if (!target || !onCreateSchedule) return;
          void Promise.resolve(onCreateSchedule(target.dto)).catch(() => {
            // The page mutation already toasts the failure.
          });
        }}
      />
    </PageLayout>
  );
}
