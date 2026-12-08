// packages/ui/src/components/Thesis/catalogFilters.ts
//
// Shared vocabulary for the catalog's status dropdown — lives outside
// ThesisCatalog.tsx so it can be exported without tripping
// react-refresh/only-export-components (value exports from component files).
import type { ThesisProgram, ThesisStatus } from "@monteai/types";

export type StatusFilter = "None" | ThesisStatus;

// "scheduled" belongs in the dropdown: ThesisStatus, StatusBadge and
// ACTIONS_BY_STATUS all already handle it — only the options list was missing
// it, which made Scheduled rows unfilterable.
export const STATUS_OPTIONS: StatusFilter[] = [
  "None",
  "pending",
  "approved",
  "scheduled",
  "rejected",
  "revision",
  "indexed",
];

export function isStatusFilter(value: unknown): value is StatusFilter {
  return STATUS_OPTIONS.some((status) => status === value);
}

export interface ThesisCatalogPreset {
  navigationKey: string;
  status: StatusFilter;
}

export function thesisCatalogNavigationState(status: StatusFilter) {
  return { catalogStatus: status };
}

export function readThesisCatalogPreset({ key, state }: { key: string; state: unknown }): ThesisCatalogPreset | undefined {
  if (!state || typeof state !== "object") return undefined;
  const { catalogStatus } = state as { catalogStatus?: unknown };
  return isStatusFilter(catalogStatus) ? { navigationKey: key, status: catalogStatus } : undefined;
}

export interface StoredCatalogFilters {
  /** null = explicitly all institutes; undefined = fall back to the profile. */
  program?: ThesisProgram | null;
  status?: StatusFilter;
  search?: string;
  navigationKey?: string;
}

export function initialCatalogFilters(
  stored: StoredCatalogFilters,
  profileProgram: ThesisProgram | null,
  preset?: ThesisCatalogPreset,
) {
  // Apply a shortcut on a new history entry, not when returning from a thesis
  // detail opened on that entry. In the latter case keep the user's edits.
  if (preset && preset.navigationKey !== stored.navigationKey) {
    return { program: null, status: preset.status, search: "" };
  }
  return {
    program: stored.program === undefined ? profileProgram : stored.program,
    status: stored.status ?? "None",
    search: stored.search ?? "",
  };
}
