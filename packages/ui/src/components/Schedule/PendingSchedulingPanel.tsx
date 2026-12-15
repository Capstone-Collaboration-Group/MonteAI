// packages/ui/src/components/Schedule/PendingSchedulingPanel.tsx
//
// Left-hand scheduling rail: pending thesis submissions whose research group
// has no defense yet, draggable onto the calendar. The header owns the
// room + panelist defaults. Those defaults persist across consecutive drops
// (plain component state owned by ScheduleCalendar) so a scheduler can book a
// whole afternoon without re-picking the panel.

import { useMemo, useState, type DragEvent } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GripVertical,
  Search,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import type {
  PanelRole,
  PanelistCandidate,
  SchedulableThesisDto,
} from "@monteai/types";
import {
  assignPanelRole,
  defaultPanelRole,
  getPanelistDisplayName,
  getPanelistInitials,
} from "@monteai/types";
import { PanelistRoleRow } from "./PanelistRoleRow";
import { SCHEDULABLE_DND_MIME } from "./scheduleDrop";
import {
  EMPTY_SCHEDULABLE_FILTERS,
  SCHEDULE_INSTITUTE_OPTIONS,
  SCHEDULE_PROGRAM_OPTIONS,
  SCHEDULE_SECTION_OPTIONS,
  activeFilterCount,
  filterSchedulableGroups,
  programDisplayName,
  type SchedulableFilters,
} from "./scheduleGroupFilters";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "../common/Modal";

/** A panelist picked in the rail header. Display data is snapshotted so the
 *  row still renders if the candidate pool reloads mid-session. */
export interface PendingPanelist {
  id: string;
  label: string;
  type: string;
  panelRole: PanelRole;
}

interface PendingSchedulingPanelProps {
  groups: SchedulableThesisDto[];
  isLoading?: boolean;
  /** Drag is enabled only for Admins/Program Heads. */
  canEdit: boolean;
  room: string;
  roomOptions: string[];
  onRoomChange: (room: string) => void;
  panelistPool: PanelistCandidate[];
  panelists: PendingPanelist[];
  onPanelistsChange: (next: PendingPanelist[]) => void;
  /** Date the rail's panel is for (the calendar's focused day), e.g. "Thu, Dec 17". */
  panelDateLabel: string;
  /** Saved day-panel state for that date. */
  dailyPanelState: "loading" | "saved" | "dirty" | "none";
  /** Persists the rail's panel as that date's day panel. */
  onSavePanel: () => void;
  /** Drops that date's default (defenses already booked keep their panel). */
  onClearPanel: () => void;
  /** The panel meets the ≥3 panelists + exactly-one-chair rule. */
  canSavePanel: boolean;
}

function typeColor(type: string): string {
  const t = type.toLowerCase();
  if (t.includes("admin")) return "#dc2626";
  if (t.includes("program")) return "#9333ea";
  if (t.includes("guest")) return "#ea580c";
  if (t.includes("panelist")) return "#0d9488";
  return "#2563eb";
}

/** Institute-colored left edge, matching the calendar's ICS / ITE / IBE palette. */
function instituteAccent(institute?: string): string {
  const inst = (institute ?? "").toLowerCase();
  if (inst.includes("computing") || inst.includes("ics"))
    return "border-l-orange-400 bg-orange-50";
  if (inst.includes("teaching") || inst.includes("education") || inst.includes("ite"))
    return "border-l-blue-400 bg-blue-50";
  if (inst.includes("business") || inst.includes("entrepreneurship") || inst.includes("ibe"))
    return "border-l-yellow-400 bg-yellow-50";
  return "border-l-primary bg-primary-container/40";
}

/**
 * Badge for a schedulable row's raw lifecycle status. The API stores
 * "Revision"; users know it as "For Revision" (same mapping as StatusBadge).
 * DORMANT branch: the rail only returns Pending rows today, so every card
 * badges as Pending — kept in case For-Revision rows return.
 */
function statusChip(status?: string): { label: string; className: string } {
  switch ((status ?? "").trim().toLowerCase()) {
    case "revision":
    case "for revision":
      return { label: "For Revision", className: "bg-orange-100 text-orange-800" };
    default:
      return { label: "Pending", className: "bg-yellow-100 text-yellow-800" };
  }
}

/** "Currently Dec 7 · 08:00–09:00 · Computer Lab 01" for a re-schedulable card. */
function existingBookingLabel(group: SchedulableThesisDto): string {
  const date = group.existingScheduleDate
    ? new Date(`${group.existingScheduleDate}T00:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : "";
  const time = group.existingScheduleStartTime
    ? `${group.existingScheduleStartTime}${
        group.existingScheduleEndingTime ? `–${group.existingScheduleEndingTime}` : ""
      }`
    : "";
  return [date, time, group.existingScheduleRoom].filter(Boolean).join(" · ");
}

/** One toggleable filter value (Institute / Program / Section). */
function FilterChip({
  label,
  title,
  selected,
  onToggle,
}: {
  label: string;
  title?: string;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={selected}
      onClick={onToggle}
      className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
        selected
          ? "border-primary bg-primary text-on-primary"
          : "border-outline/30 bg-surface text-on-surface hover:bg-surface-container-high"
      }`}
    >
      {label}
    </button>
  );
}

export function PendingSchedulingPanel({
  groups,
  isLoading = false,
  canEdit,
  room,
  roomOptions,
  onRoomChange,
  panelistPool,
  panelists,
  onPanelistsChange,
  panelDateLabel,
  dailyPanelState,
  onSavePanel,
  onClearPanel,
  canSavePanel,
}: PendingSchedulingPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  // Collapses the room/panelists/day-panel block so the submissions list
  // below keeps the height it needs (the rail is only viewport-tall).
  const [setupCollapsed, setSetupCollapsed] = useState(false);
  const [search, setSearch] = useState("");

  // Submission filters (Institute / Program / Section). The header button opens
  // a modal; edits happen on a draft and only land on the list when applied.
  const [filters, setFilters] = useState<SchedulableFilters>(EMPTY_SCHEDULABLE_FILTERS);
  const [draftFilters, setDraftFilters] = useState<SchedulableFilters>(EMPTY_SCHEDULABLE_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);

  const filterCount = activeFilterCount(filters);
  const filteredGroups = useMemo(
    () => filterSchedulableGroups(groups, filters),
    [groups, filters],
  );
  const filteredDraftCount = activeFilterCount(draftFilters);

  function openFilters() {
    setDraftFilters(filters);
    setFilterOpen(true);
  }

  function toggleDraft(key: keyof SchedulableFilters, value: string) {
    setDraftFilters((current) => {
      const values = current[key];
      return {
        ...current,
        [key]: values.includes(value)
          ? values.filter((entry) => entry !== value)
          : [...values, value],
      };
    });
  }

  function clearFilters() {
    setFilters(EMPTY_SCHEDULABLE_FILTERS);
    setDraftFilters(EMPTY_SCHEDULABLE_FILTERS);
  }

  const hasChair = panelists.filter((p) => p.panelRole === "Panel Chairperson").length === 1;
  const panelValid = panelists.length >= 3 && hasChair;
  const canDrag = canEdit && panelValid && !!room;

  const suggestions = useMemo(() => {
    if (!search.trim()) return [];
    const q = search.toLowerCase();
    return panelistPool
      .filter(
        (p) =>
          !panelists.some((x) => x.id === p.id) &&
          getPanelistDisplayName(p).toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [search, panelists, panelistPool]);

  function addPanelist(candidate: PanelistCandidate) {
    onPanelistsChange([
      ...panelists,
      {
        id: candidate.id,
        label: getPanelistDisplayName(candidate),
        type: candidate.panelistType,
        panelRole: defaultPanelRole(panelists),
      },
    ]);
    setSearch("");
  }

  function handleDragStart(event: DragEvent<HTMLDivElement>, group: SchedulableThesisDto) {
    if (!canDrag) {
      event.preventDefault();
      return;
    }
    const payload = JSON.stringify({
      thesisId: group.thesisId,
      groupId: group.groupId,
    });
    event.dataTransfer.setData(SCHEDULABLE_DND_MIME, payload);
    event.dataTransfer.setData("text/plain", payload);
    event.dataTransfer.effectAllowed = "copy";
  }

  if (collapsed) {
    return (
      <aside className="flex w-12 shrink-0 flex-col items-center gap-3 border-r border-outline-variant bg-surface py-3">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="Expand pending submissions panel"
          className="rounded-md p-1.5 text-on-surface-variant hover:bg-surface-container-high"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
        <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[11px] font-bold text-primary">
          {filteredGroups.length}
        </span>
      </aside>
    );
  }

  return (
    <aside className="flex w-80 shrink-0 flex-col border-r border-outline-variant bg-surface">
      {/* ── Header: room + panel defaults (persist between drops) ── */}
      <div className="shrink-0 border-b border-outline-variant p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight text-on-surface">
              Pending submissions
            </p>
            <p className="truncate text-[11px] text-on-surface-variant">
              Drag a group onto a day to schedule it
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="Collapse pending submissions panel"
            className="shrink-0 rounded-md p-1 text-on-surface-variant hover:bg-surface-container-high"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        {/* ── Setup block (room / panelists / day panel) — collapsible so the
             submissions list below keeps enough height to be usable ── */}
        <button
          type="button"
          onClick={() => setSetupCollapsed((v) => !v)}
          aria-expanded={!setupCollapsed}
          className="mt-3 flex w-full items-center justify-between rounded-md px-1 py-0.5 text-[11px] font-medium uppercase tracking-wide text-on-surface-variant hover:bg-surface-container-high"
        >
          Setup
          {setupCollapsed ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" />
          )}
        </button>

        {setupCollapsed ? (
          <p className="mt-1.5 truncate text-[11px] text-on-surface-variant">
            {room || "No room"} · {panelists.length} panelists · {panelDateLabel}
            {dailyPanelState === "saved" ? " · panel saved" : ""}
          </p>
        ) : (
          <>
        <div className="mt-3 flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 shrink-0 text-on-surface-variant" />
          <label className="text-[11px] font-medium uppercase tracking-wide text-on-surface-variant">
            Room
          </label>
        </div>
        <select
          value={room}
          onChange={(e) => onRoomChange(e.target.value)}
          className="mt-1 w-full rounded-lg border border-outline/30 bg-surface px-3 py-2 text-sm text-on-surface shadow-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        >
          <option value="" disabled>
            Select a room…
          </option>
          {roomOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>

        <div className="mt-3 flex items-center justify-between">
          <p className="text-[11px] font-medium uppercase tracking-wide text-on-surface-variant">
            Panelists
          </p>
          <span
            className={`text-[11px] ${panelValid ? "text-status-approved" : "text-on-surface-variant"}`}
          >
            {panelists.length} selected · min 3
          </span>
        </div>

        <div className="relative mt-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-on-surface-variant" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search panelists…"
            className="w-full rounded-lg border border-outline/30 bg-surface py-1.5 pl-8 pr-2 text-xs text-on-surface shadow-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          {suggestions.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-outline/20 bg-surface shadow-lg">
              {suggestions.map((candidate) => (
                <li key={candidate.id}>
                  <button
                    type="button"
                    onClick={() => addPanelist(candidate)}
                    className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs text-on-surface hover:bg-surface-container"
                  >
                    <span
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
                      style={{ backgroundColor: typeColor(candidate.panelistType) }}
                    >
                      {getPanelistInitials(candidate)}
                    </span>
                    <span className="flex-1 truncate">{getPanelistDisplayName(candidate)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {panelists.length > 0 && (
          <ul className="mt-2 flex max-h-32 flex-col gap-1.5 overflow-y-auto custom-scrollbar">
            {panelists.map((p) => (
              <PanelistRoleRow
                key={p.id}
                label={p.label}
                type={p.type}
                panelRole={p.panelRole}
                onRoleChange={(role) =>
                  onPanelistsChange(assignPanelRole(panelists, p.id, role))
                }
                onRemove={() => onPanelistsChange(panelists.filter((x) => x.id !== p.id))}
              />
            ))}
          </ul>
        )}

        {/* ── Day panel: pin this panel to the focused date ── */}
        <div className="mt-3 rounded-lg border border-outline/30 bg-surface-container-low/60 p-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-on-surface-variant">
              Panel for {panelDateLabel}
            </p>
            {dailyPanelState === "saved" && (
              <button
                type="button"
                onClick={onClearPanel}
                className="shrink-0 text-[11px] font-medium text-error hover:underline"
              >
                Clear
              </button>
            )}
          </div>

          <p
            className={`mt-1 text-[11px] leading-snug ${
              dailyPanelState === "saved"
                ? "text-status-approved"
                : dailyPanelState === "dirty"
                  ? "text-amber-600"
                  : "text-on-surface-variant"
            }`}
          >
            {dailyPanelState === "loading" && "Loading the saved panel…"}
            {dailyPanelState === "saved" &&
              "Saved — every drop and defense on this date uses this panel."}
            {dailyPanelState === "dirty" &&
              "Unsaved changes — saving also updates the defenses already booked on this date."}
            {dailyPanelState === "none" &&
              "Not saved yet — this selection is only a default until you save it."}
          </p>

          {dailyPanelState !== "saved" && dailyPanelState !== "loading" && (
            <button
              type="button"
              onClick={onSavePanel}
              disabled={!canSavePanel}
              className="mt-1.5 w-full rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {dailyPanelState === "dirty"
                ? "Save changes for this date"
                : `Save panel for ${panelDateLabel}`}
            </button>
          )}
        </div>

        {!panelValid ? (
          <p className="mt-2 text-[11px] leading-snug text-error">
            Pick at least 3 panelists and exactly one Panel Chairperson to start dragging.
          </p>
        ) : (
          <p className="mt-2 text-[11px] leading-snug text-on-surface-variant">
            The panel applies to every drop; save it to pin it to{" "}
            {panelDateLabel}.
          </p>
        )}
          </>
        )}
      </div>

      {/* ── Submission filters (Institute / Program / Section) ── */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-outline-variant bg-surface-container-low/40 px-3 py-1.5">
        <p className="min-w-0 truncate text-[11px] font-medium uppercase tracking-wide text-on-surface-variant">
          Submissions
          <span className="ml-1.5 font-normal normal-case tracking-normal">
            {filteredGroups.length}
            {filterCount > 0 ? ` of ${groups.length}` : ""}
          </span>
        </p>
        <button
          type="button"
          onClick={openFilters}
          className={`flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
            filterCount > 0
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-outline/30 text-on-surface-variant hover:bg-surface-container-high"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Filters
          {filterCount > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold text-on-primary">
              {filterCount}
            </span>
          )}
        </button>
      </div>

      {/* ── Draggable pending groups ── */}
      <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar p-2">
        {isLoading ? (
          <p className="p-3 text-xs text-on-surface-variant">Loading submissions…</p>
        ) : groups.length === 0 ? (
          <p className="p-3 text-xs text-on-surface-variant">
            No pending submissions to schedule.
          </p>
        ) : filteredGroups.length === 0 ? (
          <div className="p-3">
            <p className="text-xs text-on-surface-variant">
              No submissions match these filters.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-1.5 text-[11px] font-medium text-primary hover:underline"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {filteredGroups.map((group) => {
              const chip = statusChip(group.status);
              return (
                <li key={group.groupId}>
                  <div
                    draggable={canDrag}
                    onDragStart={(e) => handleDragStart(e, group)}
                    title={
                      canDrag
                        ? group.existingScheduleId
                          ? "Drop onto the calendar to reschedule this defense"
                          : "Drag onto the calendar"
                        : "Complete the panel first"
                    }
                    className={`rounded-md border border-l-4 border-outline/20 px-2 py-1.5 shadow-sm transition-transform ${instituteAccent(
                      group.institute,
                    )} ${
                      canDrag
                        ? "cursor-grab hover:scale-[1.01] active:cursor-grabbing"
                        : "cursor-not-allowed opacity-60"
                    }`}
                  >
                    <div className="flex items-start gap-1.5">
                      <GripVertical className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-60" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-1.5">
                          <p className="min-w-0 flex-1 truncate text-xs font-semibold">
                            {group.groupName || "Research Group"}
                          </p>
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${chip.className}`}
                          >
                            {chip.label}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-[11px] leading-snug opacity-90">
                          {group.researchTitle || group.title || "—"}
                        </p>
                        <p className="mt-1 truncate text-[10px] opacity-75">
                          {group.leaderName || group.leaderId}
                          {group.leaderProgram
                            ? ` • ${programDisplayName(group.leaderProgram)}`
                            : ""}
                          {group.leaderSection ? ` · Sec ${group.leaderSection}` : ""}
                          {group.submittedAt
                            ? ` • ${new Date(group.submittedAt).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                              })}`
                            : ""}
                        </p>
                        {group.existingScheduleId && (
                          <p className="mt-1 rounded bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-medium leading-snug text-amber-800">
                            Currently {existingBookingLabel(group)} — drop to reschedule
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Modal
        isOpen={filterOpen}
        onClose={() => setFilterOpen(false)}
        size="md"
        ariaLabelledBy="pending-filters-title"
      >
        <ModalHeader onClose={() => setFilterOpen(false)}>
          <span id="pending-filters-title">Filter submissions</span>
        </ModalHeader>

        <ModalBody className="space-y-5">
          <p className="text-xs text-on-surface-variant">
            Filters apply to the research group&apos;s leader. Selections within
            one category are combined (ICS or ITE); categories narrow each other.
          </p>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
              Institute
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SCHEDULE_INSTITUTE_OPTIONS.map((option) => (
                <FilterChip
                  key={option.value}
                  label={option.value}
                  title={option.label}
                  selected={draftFilters.institutes.includes(option.value)}
                  onToggle={() => toggleDraft("institutes", option.value)}
                />
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
              Program
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SCHEDULE_PROGRAM_OPTIONS.map((option) => (
                <FilterChip
                  key={option.value}
                  label={option.value}
                  title={option.label}
                  selected={draftFilters.programs.includes(option.value)}
                  onToggle={() => toggleDraft("programs", option.value)}
                />
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
              Section
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SCHEDULE_SECTION_OPTIONS.map((section) => (
                <FilterChip
                  key={section}
                  label={section}
                  selected={draftFilters.sections.includes(section)}
                  onToggle={() => toggleDraft("sections", section)}
                />
              ))}
            </div>
          </div>
        </ModalBody>

        <ModalFooter>
          <div className="mr-auto">
            <button
              type="button"
              onClick={() => setDraftFilters(EMPTY_SCHEDULABLE_FILTERS)}
              disabled={filteredDraftCount === 0}
              className="text-xs font-medium text-on-surface-variant hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-40"
            >
              Clear all
            </button>
          </div>
          <button
            type="button"
            onClick={() => setFilterOpen(false)}
            className="rounded-lg border border-outline/50 bg-surface px-3 py-1.5 text-xs text-on-surface-variant transition-colors hover:bg-surface-container-high"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              setFilters(draftFilters);
              setFilterOpen(false);
            }}
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary transition-colors hover:bg-primary/90"
          >
            Apply
          </button>
        </ModalFooter>
      </Modal>
    </aside>
  );
}
