// packages/ui/src/pages/ThesisCatalogPage.tsx
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTheses } from "@monteai/hooks";
import type { ThesisService } from "@monteai/api";
import { THESIS_PROGRAMS, toThesisSummary } from "@monteai/types";
import type { ThesisActionType, ThesisProgram } from "@monteai/types";
import { ThesisCatalog, ThesisCatalogSkeleton } from "../components/Thesis";
import type { CatalogNotice } from "../components/Thesis";
import { STATUS_OPTIONS, type StatusFilter } from "../components/Thesis/catalogFilters";
import { ErrorState } from "../components/common";

// ── Filter persistence (sessionStorage) ─────────────────────────────────────
// The catalog's two dropdowns + search box are owned HERE (not inside
// ThesisCatalog) and mirrored to sessionStorage on every change, so the
// choices survive skeleton swaps, detail → back navigation and reloads
// within the session. sessionStorage (not localStorage): a fresh app
// launch starts from the profile seed again.
const FILTERS_STORAGE_KEY = "monteai.catalog.filters.v1";

interface StoredCatalogFilters {
  /** Program code, or an explicit null = "All Institutes". Undefined = not stored. */
  program?: ThesisProgram | null;
  status?: StatusFilter;
  search?: string;
}

function readStoredFilters(): StoredCatalogFilters {
  try {
    const raw = sessionStorage.getItem(FILTERS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const { program, status, search } = parsed as Record<string, unknown>;

    // Sanitize on read: an unknown program/status (stale enum, hand-edited
    // storage) falls back to the seed instead of poisoning the dropdowns.
    return {
      program:
        program === null
          ? null // stored "All Institutes" — an explicit choice, keep it
          : typeof program === "string" &&
              THESIS_PROGRAMS.some((p) => p.code === program)
            ? (program as ThesisProgram)
            : undefined,
      status:
        typeof status === "string" && (STATUS_OPTIONS as string[]).includes(status)
          ? (status as StatusFilter)
          : undefined,
      search: typeof search === "string" ? search : undefined,
    };
  } catch {
    return {};
  }
}

function writeStoredFilters(filters: StoredCatalogFilters): void {
  try {
    sessionStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filters));
  } catch {
    // Storage unavailable (private mode / quota) — filters just don't persist.
  }
}


interface ThesisCatalogPageProps {
  thesisService: ThesisService;
  onViewDetails?: (thesisId: string) => void;
  onSelectThesis?: (thesisId: string) => void;
  onThesisAction?: (thesisId: string, action: ThesisActionType) => void;
  /** Which moderation actions this viewer is allowed to take. Omit/empty for read-only roles (Student). */
  allowedActions?: ThesisActionType[];
  /** RBAC: render the upload CTA only for roles allowed to upload (Admin). */
  canUpload?: boolean;
  onUploadThesis?: () => void;
  onFilterClick?: () => void;
  /** Optional banner above the catalog (edit/delete results, load failures). */
  notice?: CatalogNotice | null;
  onDismissNotice?: () => void;
  /**
   * Institute filter seed — the account's own institute mapped to a program
   * code via programFromInstitute (Admins → null = All Institutes). Apps gate
   * their first render on profile load, so this is stable before mount.
   */
  initialProgram?: ThesisProgram | null;
  /** Admin-side registry: show the Student / Faculty / Admin submitter chip. */
  showSubmitter?: boolean;
}

export function ThesisCatalogPage({
  thesisService,
  onViewDetails,
  onSelectThesis,
  onThesisAction,
  allowedActions = [],
  canUpload = false,
  onUploadThesis,
  notice = null,
  onDismissNotice,
  initialProgram = null,
  showSubmitter = false,
  // onFilterClick, remove this comment if there will be future Filter features from the ThesisCatalog Component.
}: ThesisCatalogPageProps) {
  // Controlled filters, seeded ONCE from sessionStorage — the stored value
  // wins over the profile institute seed (an explicit "All Institutes" is
  // stored as null and kept), then owned here and mirrored back on every
  // change so they survive remounts (skeleton swaps, detail → back, reload).
  const [storedFilters] = useState(readStoredFilters);
  const [program, setProgram] = useState<ThesisProgram | null>(
    () => (storedFilters.program !== undefined ? storedFilters.program : initialProgram),
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    () => storedFilters.status ?? "None",
  );
  const [search, setSearch] = useState(() => storedFilters.search ?? "");

  useEffect(() => {
    writeStoredFilters({ program, status: statusFilter, search });
  }, [program, statusFilter, search]);

  const { theses: rawTheses, isLoading, isError, refetch } = useTheses(thesisService, program);

  const theses = useMemo(() => rawTheses.map(toThesisSummary), [rawTheses]);
  const featuredThesis = theses[0];

  const counts = useMemo(() => {
    const active = theses.filter((t) => t.status === "pending" || t.status === "revision").length;
    // "indexed" counts as archived: admin uploads land Indexed immediately
    // (no review step), so leaving it out would hide them from both buckets.
    // "scheduled" joins them — it's a post-approval state, grouped the same
    // way the Dashboard groups approved + scheduled.
    const archived = theses.filter(
      (t) =>
        t.status === "approved" ||
        t.status === "scheduled" ||
        t.status === "rejected" ||
        t.status === "indexed",
    ).length;
    return { active, archived };
  }, [theses]);

  const searchTheses = useCallback(
    (query: string, mode: "exact" | "semantic") => thesisService.searchTheses(query, mode),
    [thesisService],
  );

  // Skeleton only for the FIRST load (no rows yet, no placeholder to show).
  // useTheses keeps the previous institute's rows during a switch, so the
  // catalog — and its filter/search UI — stays mounted and keeps its values.
  if (isLoading && rawTheses.length === 0) {
    return <ThesisCatalogSkeleton />;
  }

  if (isError) {
    return (
      <div className="h-full overflow-y-auto bg-surface-container-low p-8">
        <ErrorState
          title="Thesis catalog unavailable"
          message="We couldn't load the thesis catalog. Check your connection and try again."
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <ThesisCatalog
      featuredThesis={featuredThesis ?? null}
      theses={theses}
      thesisData={rawTheses}
      counts={counts}
      isLoading={isLoading}
      onViewDetails={onViewDetails}
      onSelectThesis={onSelectThesis}
      onThesisAction={allowedActions.length ? onThesisAction : undefined}
      allowedActions={allowedActions}
      canUpload={canUpload}
      onUploadThesis={onUploadThesis}
      notice={notice}
      onDismissNotice={onDismissNotice}
      // Stable identity: a fresh arrow every render made the search effect
      // in ThesisCatalog re-run (duplicate requests) on each page render.
      searchTheses={searchTheses}
      program={program}
      onProgramChange={setProgram}
      statusFilter={statusFilter}
      onStatusFilterChange={setStatusFilter}
      search={search}
      onSearchChange={setSearch}
      showSubmitter={showSubmitter}
      // onFilterClick={onFilterClick}
    />
  );
}