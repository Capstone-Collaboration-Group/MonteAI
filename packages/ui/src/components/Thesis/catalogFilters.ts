// packages/ui/src/components/Thesis/catalogFilters.ts
//
// Shared vocabulary for the catalog's status dropdown — lives outside
// ThesisCatalog.tsx so it can be exported without tripping
// react-refresh/only-export-components (value exports from component files).
import type { ThesisStatus } from "@monteai/types";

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
