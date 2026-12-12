import { useState, useMemo, useEffect, useRef } from "react";
import { Modal, ModalHeader } from "../common/Modal";
import { Button } from "../Button";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { showToast } from "../common";
import { getApiErrorMessage } from "@monteai/utils";
import type {
  CreateScheduleDto,
  DailyPanelResponseDto,
  DailyPanelistDto,
  PanelistCandidate,
  PanelistType,
  PanelRole,
} from "@monteai/types";
import {
  assignPanelRole,
  defaultPanelRole,
  getPanelistDisplayName,
  getPanelistInitials,
} from "@monteai/types";
import { PanelistRoleRow } from "./PanelistRoleRow";
import { toServerPanelistType, VENUES } from "./scheduleDrop";

interface ScheduleDefenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  thesis: {
    id: string;
    groupId: string;
    title: string;
    author: string;
    institute: string;
    section: string;
  };
  scheduledBy: string;
  panelistPool?: PanelistCandidate[]
  /**
   * Loads the defense panel saved for a whole DATE (the schedule page's day
   * panel). When the picked date has one, the modal prefills its panelists —
   * until the user edits the panel themselves. Omitted on hosts that don't
   * expose day panels, which keeps the modal purely manual.
   */
  onLoadDailyPanel?: (date: string) => Promise<DailyPanelResponseDto | null>;
  /** May return a promise — the modal stays open (with a toast) when it rejects. */
  onConfirm: (data: CreateScheduleDto) => void | Promise<unknown>;
}

// Color keyed by panelistType — replaces the old per-object color field
const PANELIST_TYPE_COLORS: Record<PanelistCandidate["panelistType"], string> = {
  faculty:          "#2563eb",
  "program-head":   "#9333ea",
  admin:            "#dc2626",
  panelist:         "#0d9488",
  guest:            "#ea580c",
};

function calcDuration(start: string, end: string): string | null {
  if (!start || !end) return null;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const mins = eh * 60 + em - (sh * 60 + sm);
  if (mins <= 0) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h${m > 0 ? ` ${m}m` : ""}` : `${m}m`;
}

// ── A picked panelist plus the defense-panel role recorded for the proceedings ──
interface ScheduledPanelist {
  id: string;
  panelRole: PanelRole;
  candidate: PanelistCandidate;
}

/** Server enum ("ProgramHead") → the pool's lowercase display type. */
const DAY_PANEL_TYPE_TO_POOL: Record<PanelistType, PanelistCandidate["panelistType"]> = {
  Faculty:     "faculty",
  ProgramHead: "program-head",
  Admin:       "admin",
  Panelist:    "panelist",
  Guest:       "guest",
};

/** Any stored role (null/legacy) → one the modal can display and re-save. */
function normalizeDayPanelRole(role?: string | null): PanelRole {
  return role === "Panel Chairperson" || role === "Capstone Adviser"
    ? role
    : "Panel Member";
}

/** "Thu, Dec 17" for a `yyyy-mm-dd` date. */
function formatDayPanelDate(dateKey: string): string {
  return new Date(`${dateKey}T00:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/**
 * A saved day-panel entry → a row this modal can render and submit. The
 * panelist pool wins when it holds the id (it carries the real profile), so
 * internal panelist/guest ids — which the pool never contains — fall back to
 * a candidate synthesized from the server-resolved display name.
 */
function dayPanelistToScheduled(
  entry: DailyPanelistDto,
  pool: PanelistCandidate[],
): ScheduledPanelist | null {
  const panelRole = normalizeDayPanelRole(entry.role);
  const pooled = pool.find((p) => p.id === entry.panelistId);
  if (pooled) return { id: entry.panelistId, panelRole, candidate: pooled };

  const name = (entry.panelistName ?? "").trim();
  if (!name) return null; // nothing readable to show or submit

  // Split "Juan D. Dela Cruz Jr." → firstName "Juan", lastName the rest, so
  // the avatar initials still come out right.
  const parts = name.split(/\s+/);
  const candidate = {
    id: entry.panelistId,
    email: "",
    firstName: parts[0],
    lastName: parts.length > 1 ? parts.slice(1).join(" ") : parts[0],
    role: "",
    panelistType: DAY_PANEL_TYPE_TO_POOL[entry.panelistType] ?? "faculty",
    assignments: [],
    isAssigned: true,
  } as PanelistCandidate;

  return { id: entry.panelistId, panelRole, candidate };
}

function SectionLabel({ number, label }: { number: number; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
        {number}
      </span>
      <p className="text-xs font-semibold uppercase tracking-widest text-on-surface-variant">
        {label}
      </p>
    </div>
  );
}

export function ScheduleDefenseModal({
  isOpen,
  onClose,
  thesis,
  scheduledBy,
  panelistPool = [],
  onLoadDailyPanel,
  onConfirm,
}: ScheduleDefenseModalProps) {
  const [defenseDate, setDefenseDate]         = useState("");
  const [startTime, setStartTime]             = useState("");
  const [endTime, setEndTime]                 = useState("");
  const [selectedPanelists, setSelectedPanelists] = useState<ScheduledPanelist[]>([]);
  const [search, setSearch]                   = useState("");
  const [venue, setVenue]                     = useState("");
  const [confirmOpen, setConfirmOpen]         = useState(false);
  const [pendingPayload, setPendingPayload]   = useState<CreateScheduleDto | null>(null);
  const [isSubmitting, setIsSubmitting]       = useState(false);
  /** Date whose saved day panel prefilled the current selection, if any. */
  const [dayPanelDate, setDayPanelDate]       = useState<string | null>(null);

  // Once the user adds/removes/retitles a panelist themselves, the day panel
  // must stop overwriting their pick — including on a later date change.
  const panelEditedRef = useRef(false);

  const duration   = useMemo(() => calcDuration(startTime, endTime), [startTime, endTime]);
  const hasChair   = selectedPanelists.some((p) => p.panelRole === "Panel Chairperson");
  const canConfirm =
    defenseDate && startTime && endTime && selectedPanelists.length >= 3 && venue && hasChair;

  const suggestions = useMemo(() => {
    if (!search.trim()) return [];
    const q = search.toLowerCase();
    return panelistPool.filter(
      (p) =>
        !selectedPanelists.find((x) => x.id === p.id) &&
        getPanelistDisplayName(p).toLowerCase().includes(q),
    );
  }, [search, selectedPanelists, panelistPool]);

  // ── addPanelist now accepts PanelistCandidate, not old Panelist ──────────
  function addPanelist(p: PanelistCandidate) {
    // First pick becomes the Panel Chairperson; the rest Panel Members.
    panelEditedRef.current = true;
    setSelectedPanelists((prev) => [
      ...prev,
      { id: p.id, panelRole: defaultPanelRole(prev), candidate: p },
    ]);
    setSearch("");
  }

  function removePanelist(id: string) {
    panelEditedRef.current = true;
    setSelectedPanelists((prev) => prev.filter((x) => x.id !== id));
  }

  // Chairperson and Adviser are exclusive — assignPanelRole clears the role
  // from whoever held it so the panel can never end up with two chairs.
  function handleRoleChange(id: string, role: PanelRole) {
    panelEditedRef.current = true;
    setSelectedPanelists((prev) => assignPanelRole(prev, id, role));
  }

  // ── Day-panel prefill ────────────────────────────────────────────────────
  // Picking a date adopts the panel saved for that day (the scheduler's
  // "panel for this date"), so scheduling a defense on a day panel date
  // starts from the same panelists the calendar books with. Runs on open and
  // on every date change; never re-runs over a hand-edited panel. The hint is
  // cleared by the user's own actions (date change / close), never here.
  useEffect(() => {
    const load = onLoadDailyPanel;
    if (!isOpen || !load || !defenseDate || panelEditedRef.current) return;

    let cancelled = false;
    void (async () => {
      let panel: DailyPanelResponseDto | null;
      try {
        panel = (await load(defenseDate)) ?? null;
      } catch {
        panel = null; // no panel (or unreachable) — leave the manual flow alone
      }
      if (cancelled) return;

      const rows = (panel?.panelists ?? [])
        .map((entry) => dayPanelistToScheduled(entry, panelistPool))
        .filter((row): row is ScheduledPanelist => row !== null);
      if (rows.length === 0) return; // no day panel for that date

      setSelectedPanelists(rows);
      setDayPanelDate(defenseDate);
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on open + date; the pool/callback arrive from props and are read at fetch time.
  }, [isOpen, defenseDate]);

  // A new date may have a different panel (or none) — drop the stale hint so
  // the effect above decides what to show for the new day.
  function handleDateChange(value: string) {
    setDefenseDate(value);
    setDayPanelDate(null);
  }

  // Every close path goes through here so the hint never survives into the
  // next open (the rest of the form deliberately keeps its values).
  function handleClose() {
    setDayPanelDate(null);
    onClose();
  }

  function handleConfirm() {
    // Pool candidates carry lowercase types ("faculty"/"program-head"/"admin");
    // send the server's PascalCase enum names like the edit modal does.
    const payload: CreateScheduleDto = {
      scheduledBy,
      groupId: thesis.groupId,
      date: defenseDate,
      startTime,
      endingTime: endTime,
      roomVenue: venue,
      panelists: selectedPanelists.map((p) => ({
        panelistId: p.id,
        panelistType: toServerPanelistType(p.candidate.panelistType),
        // The proceedings read this back for Section II's Designation/Role.
        role: p.panelRole,
      })),
    };
    setPendingPayload(payload);
    setConfirmOpen(true);
  }

  async function handleFinalConfirm() {
    if (!pendingPayload || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onConfirm(pendingPayload);
      setConfirmOpen(false);
      setPendingPayload(null);
      handleClose();
      // Mirror the error toast: confirm the save with what was scheduled.
      const dateLabel = new Date(`${defenseDate}T00:00:00`).toLocaleDateString(
        "en-US",
        { weekday: "long", month: "long", day: "numeric", year: "numeric" },
      );
      showToast({
        title: "Schedule created successfully",
        description: `${dateLabel} • ${startTime} – ${endTime} • ${venue}`,
        type: "success",
      });
    } catch (err) {
      // Conflict/validation rejection: close only the confirm step and keep the
      // form open so the date, time, venue, or panelists can be adjusted.
      setConfirmOpen(false);
      setPendingPayload(null);
      showToast({
        title: "Could not create the schedule",
        description: getApiErrorMessage(
          err,
          "The timeslot or a panelist booking conflicts with an existing schedule.",
        ),
        type: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleCancelConfirm() {
    if (isSubmitting) return;
    setConfirmOpen(false);
    setPendingPayload(null);
  }

  return (
    <>
 
    <Modal isOpen={isOpen} onClose={handleClose} size="xl" className="!max-w-5xl max-h-[calc(100vh-2rem)]">

      {/* ── Header ── */}
      <ModalHeader onClose={onClose}>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="text-base font-semibold leading-tight text-on-surface">Schedule Defense</p>
            <p className="flex min-w-0 items-center gap-1 text-xs font-normal">
              <span className="truncate text-primary">{thesis.id}</span>
              <span className="shrink-0 text-on-surface-variant">|</span>
              <span className="truncate text-on-surface-variant">{thesis.author}</span>
            </p>
          </div>
        </div>
      </ModalHeader>

      {/* ── Body ── */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:flex-row">

        {/* ── Sidebar ── */}
        <aside className="
          flex shrink-0 flex-row flex-wrap items-start gap-x-8 gap-y-3
          overflow-hidden border-b border-outline/10 bg-surface-container-low/40
          p-4
          lg:w-48 lg:flex-col lg:gap-5 lg:border-b-0 lg:border-r lg:p-5
        ">
          <div className="min-w-0 max-w-full">
            <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-widest text-on-surface-variant">
              Institute/Program
            </p>
            <p className="break-all text-sm font-semibold text-primary">
              {thesis.institute || <span className="italic text-on-surface-variant/50">—</span>}
            </p>
          </div>

          <div className="min-w-0 max-w-full">
            <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-widest text-on-surface-variant">
              Section/Leader
            </p>
            <p className="break-all text-sm font-semibold text-primary">
              {thesis.section || <span className="italic text-on-surface-variant/50">—</span>}
            </p>
          </div>

          <div className="mt-auto hidden lg:block">
            <div className="rounded-lg border border-outline/10 bg-surface p-3 text-xs leading-relaxed text-on-surface-variant">
              <span className="font-semibold text-on-surface">Min. 3 panelists</span>{" "}
              must be selected before confirming.
            </div>
          </div>
        </aside>

        {/* ── Form ── */}
        <div className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="flex flex-col gap-7">

            {/* 1. Date & Time */}
            <section>
              <SectionLabel number={1} label="Date & Time" />
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:gap-4">

                <div className="min-w-0 flex-1">
                  <label className="mb-1.5 block text-xs font-medium text-on-surface-variant">
                    Defense Date
                  </label>
                  <input
                    type="date"
                    value={defenseDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="w-full rounded-lg border border-outline/30 bg-surface px-3 py-2.5 text-sm text-on-surface shadow-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <label className="mb-1.5 block text-xs font-medium text-on-surface-variant">
                    Time Range
                  </label>
                  <div className="flex items-center gap-2 rounded-lg border border-outline/30 bg-surface px-3 py-2 shadow-sm focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[9px] font-semibold uppercase tracking-widest text-on-surface-variant">
                        Start
                      </span>
                      <input
                        type="time"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="w-full bg-transparent text-sm text-on-surface focus:outline-none"
                      />
                    </div>
                    <svg className="h-4 w-4 shrink-0 text-on-surface-variant" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
                    </svg>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[9px] font-semibold uppercase tracking-widest text-on-surface-variant">
                        End
                      </span>
                      <input
                        type="time"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="w-full bg-transparent text-sm text-on-surface focus:outline-none"
                      />
                    </div>
                  </div>
                  {duration && (
                    <p className="mt-1.5 flex items-center gap-1 text-xs text-primary">
                      <svg className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                          d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      Duration: {duration}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* 2. Panelist Selection */}
            <section>
              <div className="flex flex-wrap items-center justify-between gap-y-1">
                <SectionLabel number={2} label="Panelist Selection" />
                <span className="text-xs text-on-surface-variant">Min 3 required</span>
              </div>

              {dayPanelDate && (
                <p className="mt-2 flex items-start gap-1.5 text-xs leading-snug text-primary">
                  <svg className="mt-0.5 h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-1.13a4 4 0 100-8 4 4 0 000 8z" />
                  </svg>
                  <span>
                    Prefilled from the panel saved for {formatDayPanelDate(dayPanelDate)} —
                    adjust it if this defense needs a different panel.
                  </span>
                </p>
              )}

              <div className="relative mt-4">
                <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75M9 11a4 4 0 100-8 4 4 0 000 8z" />
                </svg>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name…"
                  className="w-full rounded-lg border border-outline/30 bg-surface py-2.5 pl-9 pr-3 text-sm text-on-surface shadow-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                {suggestions.length > 0 && (
                  <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-outline/20 bg-surface shadow-lg">
                    {suggestions.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => addPanelist(p)}
                          className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-on-surface transition-colors hover:bg-surface-container"
                        >
                          <span
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                            style={{ backgroundColor: PANELIST_TYPE_COLORS[p.panelistType] }}
                          >
                            {getPanelistInitials(p)}
                          </span>
                          <span className="flex-1 truncate">{getPanelistDisplayName(p)}</span>
                          {/* Role badge */}
                          <span className="shrink-0 rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-medium capitalize text-on-surface-variant">
                            {p.panelistType.replace("-", " ")}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {selectedPanelists.length > 0 && (
                <ul className="mt-3 flex flex-col gap-2">
                  {selectedPanelists.map((p) => (
                    <PanelistRoleRow
                      key={p.id}
                      label={getPanelistDisplayName(p.candidate)}
                      initials={getPanelistInitials(p.candidate)}
                      type={p.candidate.panelistType}
                      panelRole={p.panelRole}
                      onRoleChange={(role) => handleRoleChange(p.id, role)}
                      onRemove={() => removePanelist(p.id)}
                    />
                  ))}
                </ul>
              )}
              {selectedPanelists.length > 0 && !hasChair && (
                <p className="mt-2 text-xs text-error">
                  Assign exactly one panelist as Panel Chairperson before confirming.
                </p>
              )}
            </section>

            {/* 3. Room Venue */}
            <section>
              <SectionLabel number={3} label="Room Venue" />
              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-medium text-on-surface-variant">
                  Location Detail
                </label>
                <div className="relative">
                  <select
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    className="w-full appearance-none rounded-lg border border-outline/30 bg-surface px-3 py-2.5 pr-9 text-sm text-on-surface shadow-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="" disabled>Select a venue…</option>
                    {VENUES.map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </select>
                  <svg className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>
            </section>

          </div>
        </div>
      </div>

      {/* ── Footer ── */}
      <div className="flex flex-col-reverse gap-2 border-t border-outline/10 bg-surface-container-low/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:gap-3 sm:px-6 sm:py-4">
        <Button
          variant="ghost"
          onClick={handleClose}
          className="w-full border border-outline/30 shadow-sm sm:w-auto"
        >
          Cancel
        </Button>
        <Button
          variant="primary"
          onClick={handleConfirm}
          disabled={!canConfirm}
          className="inline-flex w-full items-center justify-center gap-2 shadow-sm sm:w-auto"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          Confirm Schedule
        </Button>
      </div>

    </Modal>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Schedule Creation"
        description={`You are about to schedule a defense for "${thesis.title}" by ${thesis.author}. Please review the details before confirming.`}
        confirmLabel="Create Schedule"
        cancelLabel="Go Back"
        loading={isSubmitting}
        onConfirm={handleFinalConfirm}
        onCancel={handleCancelConfirm}
      >
        {pendingPayload && (
          <div className="space-y-2 rounded-lg border border-outline/10 bg-surface-container-low p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Date</span>
              <span className="font-medium text-on-surface">{pendingPayload.date}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Time</span>
              <span className="font-medium text-on-surface">{pendingPayload.startTime} – {pendingPayload.endingTime}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Venue</span>
              <span className="font-medium text-on-surface">{pendingPayload.roomVenue}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-on-surface-variant">Panelists</span>
              <span className="text-right font-medium text-on-surface">
                {selectedPanelists.map((p) => (
                  <span key={p.id} className="block">
                    {getPanelistDisplayName(p.candidate)} — {p.panelRole}
                  </span>
                ))}
              </span>
            </div>
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}