// packages/ui/src/pages/ThesisCatalogPage.tsx
import { useEffect, useMemo, useState } from "react";
import { useThesisCatalog, useThesisCatalogSearch, useThesisCounts } from "@monteai/hooks";
import type { ThesisService } from "@monteai/api";
import { THESIS_PROGRAMS, toThesisSummary } from "@monteai/types";
import type { ThesisActionType, ThesisProgram } from "@monteai/types";
import { ThesisCatalog } from "../components/Thesis";
import type { CatalogNotice } from "../components/Thesis";
import {
  initialCatalogFilters,
  isStatusFilter,
  type StatusFilter,
  type StoredCatalogFilters,
  type ThesisCatalogPreset,
} from "../components/Thesis/catalogFilters";

// ── Filter persistence (sessionStorage) ─────────────────────────────────────
// The catalog's two dropdowns + search box are owned HERE (not inside
// ThesisCatalog) and mirrored to sessionStorage on every change, so the
// choices survive skeleton swaps, detail → back navigation and reloads
// within the session. sessionStorage (not localStorage): a fresh app
// launch starts from the profile seed again.
const FILTERS_STORAGE_KEY = "monteai.catalog.filters.v1";

function readStoredFilters(): StoredCatalogFilters {
  try {
    const raw = sessionStorage.getItem(FILTERS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const { program, status, search, navigationKey } = parsed as Record<string, unknown>;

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
      status: isStatusFilter(status) ? status : undefined,
      search: typeof search === "string" ? search : undefined,
      navigationKey: typeof navigationKey === "string" ? navigationKey : undefined,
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
  /** Thesis with a catalogue operation in flight (row spinner + disabled menu). */
  pendingThesisId?: string | null;
  /**
   * Institute filter seed — the account's own institute mapped to a program
   * code via programFromInstitute (Admins → null = All Institutes). Apps gate
   * their first render on profile load, so this is stable before mount.
   */
  initialProgram?: ThesisProgram | null;
  /** Dashboard shortcut; takes precedence over saved filters on a new entry. */
  preset?: ThesisCatalogPreset;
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
  pendingThesisId = null,
  initialProgram = null,
  preset,
  showSubmitter = false,
  // onFilterClick, remove this comment if there will be future Filter features from the ThesisCatalog Component.
}: ThesisCatalogPageProps) {
  const [initialFilters] = useState(() => initialCatalogFilters(readStoredFilters(), initialProgram, preset));
  const [program, setProgram] = useState<ThesisProgram | null>(initialFilters.program);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialFilters.status);
  const [search, setSearch] = useState(initialFilters.search);
  const navigationKey = preset?.navigationKey;

  useEffect(() => {
    writeStoredFilters({ program, status: statusFilter, search, navigationKey });
  }, [program, statusFilter, search, navigationKey]);

  const searchTerm = search.trim();
  const [debouncedSearch, setDebouncedSearch] = useState(searchTerm);
  const isSearching = searchTerm.length > 0;
  const searchReady = searchTerm === debouncedSearch;
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchTerm), 400);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const filter = {
    program: program ?? undefined,
    status: statusFilter === "None" ? undefined : statusFilter,
  };
  const catalog = useThesisCatalog(thesisService, filter, !isSearching);
  const searchResults = useThesisCatalogSearch(thesisService, debouncedSearch, filter, isSearching && searchReady);
  const { counts, isError: countsError } = useThesisCounts(thesisService);

  const theses = useMemo(() => {
    if (isSearching) return searchReady ? (searchResults.data?.theses ?? []).map(toThesisSummary) : [];
    return catalog.data?.pages.flatMap((page) => page.items.map(toThesisSummary)) ?? [];
  }, [catalog.data, searchResults.data, isSearching, searchReady]);
  const isLoading = isSearching ? !searchReady || searchResults.isLoading : catalog.isLoading;
  const loadError = isSearching
    ? searchReady && searchResults.isError && !searchResults.data
      ? "Search couldn't be completed. Try again in a moment."
      : undefined
    : catalog.isError && !catalog.data
      ? "We couldn't load the thesis catalog. Check your connection and try again."
      : undefined;

  return (
    <ThesisCatalog
      featuredThesis={isSearching ? null : (theses[0] ?? null)}
      theses={theses}
      counts={counts}
      countsError={countsError}
      isLoading={isLoading}
      loadError={loadError}
      onRetry={() => void (isSearching ? searchResults.refetch() : catalog.refetch())}
      onLoadMore={!isSearching && catalog.hasNextPage ? () => void catalog.fetchNextPage() : undefined}
      loadingMore={catalog.isFetchingNextPage}
      loadMoreError={catalog.isFetchNextPageError}
      usedSemantic={searchReady && searchResults.data?.usedSemantic}
      searchWarning={searchReady ? searchResults.data?.warning : undefined}
      onViewDetails={onViewDetails}
      onSelectThesis={onSelectThesis}
      onThesisAction={allowedActions.length ? onThesisAction : undefined}
      allowedActions={allowedActions}
      canUpload={canUpload}
      onUploadThesis={onUploadThesis}
      notice={notice}
      onDismissNotice={onDismissNotice}
      pendingThesisId={pendingThesisId}
      program={program}
      onProgramChange={setProgram}
      statusFilter={statusFilter}
      onStatusFilterChange={setStatusFilter}
      search={search}
      onSearchChange={setSearch}
      showSubmitter={showSubmitter}
    />
  );
}
