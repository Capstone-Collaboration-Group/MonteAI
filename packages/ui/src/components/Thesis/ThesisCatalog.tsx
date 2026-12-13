// packages/ui/src/components/Thesis/ThesisCatalog.tsx
import { THESIS_PROGRAMS } from "@monteai/types";
import type { ThesisSummary, ThesisCountsDto, ThesisActionType, ThesisProgram } from "@monteai/types";
import { STATUS_OPTIONS, type StatusFilter } from "./catalogFilters";

import { FeaturedThesisCard } from "./FeaturedThesisCard";
import { SubmissionHealthCard } from "./SubmissionHealthCard";
import { ThesisListView } from "./ThesisListView";
import { PageHeader, PageLayout} from "../common";
import { Input } from "../Input";
import { Button } from "../Button";
import { Alert } from "../common/Alert";
import { ErrorState } from "../common/ErrorState";
import { LoaderCircle, Search, UploadCloud, X } from "lucide-react";

/** Status banner for catalog operations (edit/delete results, load failures). */
export interface CatalogNotice {
    variant: "success" | "error";
    message: string;
}

interface ThesisCatalogProps {
  featuredThesis: ThesisSummary | null;
  theses: ThesisSummary[];
  counts: ThesisCountsDto | null;
  countsError?: boolean;
  isLoading?: boolean;
  loadError?: string;
  onRetry?: () => void;
  onLoadMore?: () => void;
  loadingMore?: boolean;
  loadMoreError?: boolean;
  usedSemantic?: boolean;
  searchWarning?: string;
  onViewDetails?: (thesisId: string) => void;
  onSelectThesis?: (thesisId: string) => void;
  onThesisAction?: (thesisId: string, action: ThesisActionType) => void;
  allowedActions?: ThesisActionType[];
  /** RBAC: only render the upload CTA when the viewer is allowed to upload (Admin). */
  canUpload?: boolean;
  onUploadThesis?: () => void;
  /** Optional banner above the catalog (edit/delete results, load failures). */
  notice?: CatalogNotice | null;
  onDismissNotice?: () => void;
  /**
   * Thesis whose approve / reindex / status / visibility request is in flight.
   * The owning page also raises an amber toast; this drives the ROW state so
   * the admin can see which thesis is working and cannot fire it twice.
   */
  pendingThesisId?: string | null;
  /**
   * Institute filter (null = All Institutes). Controlled by the owning page,
   * which seeds it from the account's own institute. Omit to hide the control.
   */
  program?: ThesisProgram | null;
  onProgramChange?: (program: ThesisProgram | null) => void;
  /**
   * Status filter (None = All statuses). Controlled by the owning page so the
   * choice survives remounts (skeleton swaps, detail → back navigation);
   * defaults to "None" when omitted.
   */
  statusFilter?: StatusFilter;
  onStatusFilterChange?: (status: StatusFilter) => void;
  /**
   * Search box text — controlled + persisted by the owning page, so a
   * restored query re-runs on mount instead of starting blank.
   */
  search?: string;
  onSearchChange?: (value: string) => void;
  /** Admin-side registry: show the Student / Faculty / Admin submitter chip. */
  showSubmitter?: boolean;
}

export function ThesisCatalog({
  featuredThesis,
  theses,
  counts,
  countsError = false,
  isLoading = false,
  loadError,
  onRetry,
  onLoadMore,
  loadingMore = false,
  loadMoreError = false,
  usedSemantic = false,
  searchWarning,

  onViewDetails,
  onSelectThesis,
  onThesisAction,
  allowedActions = [],
  canUpload = false,
  onUploadThesis,
  notice = null,
  onDismissNotice,
  pendingThesisId = null,
  program = null,
  onProgramChange,
  statusFilter = "None",
  onStatusFilterChange,
  search = "",
  onSearchChange,
  showSubmitter = false,
}: ThesisCatalogProps) {
  const isSearching = Boolean(search.trim());

 return (
    // 2. Wrap the whole screen in PageLayout, allowing internal scrolling
    <PageLayout className="overflow-y-auto">
      
      {/* 3. Keep your content constrained and centered */}
      <div className="mx-auto flex w-full min-w-0 max-w-7xl flex-col gap-6 p-4 sm:p-6 xl:p-8">
        
        <PageHeader
          eyebrow="Thesis management"
          title="Catalog"
          actions={
            <div className="flex flex-wrap items-center gap-3">
              {canUpload && onUploadThesis && (
                <Button
                  type="button"
                  onClick={onUploadThesis}
                  className="rounded-full shadow-sm"
                >
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <UploadCloud className="h-4 w-4" />
                    Upload thesis
                  </span>
                </Button>
              )}

              <div className="relative w-full xl:w-72">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
                />
                <Input
                  aria-label="Search theses by title, author, or keywords"
                  placeholder="Search by title, author, or keywords"
                  value={search}
                  onChange={(e) => onSearchChange?.(e.currentTarget.value)}
                  className="rounded-full border-outline-variant bg-surface-container-low pl-9 pr-9"
                />
                {isSearching && isLoading && (
                  <LoaderCircle
                    aria-label="Searching theses"
                    className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary"
                  />
                )}
              </div>

              <div className="min-w-32 flex-1">
                <select
                  aria-label="Filter by institute"
                  value={program ?? "all"}
                  onChange={(e) =>
                    onProgramChange?.(
                      e.target.value === "all" ? null : (e.target.value as ThesisProgram)
                    )
                  }
                  className="h-10 w-full rounded-full border border-outline-variant bg-surface-container-low px-3 text-sm"
                >
                  <option value="all">All Institutes</option>
                  {THESIS_PROGRAMS.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.code}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-28 flex-1">
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) =>
                    onStatusFilterChange?.(e.target.value as StatusFilter)
                  }
                  className="h-10 w-full rounded-full border border-outline-variant bg-surface-container-low px-3 text-sm"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s === "None" ? "All statuses" : s.charAt(0).toUpperCase() + s.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          }
        />

        {notice && (
          <div className="relative">
            <Alert
              variant={notice.variant}
              title={notice.variant === "success" ? "Done" : "Something went wrong"}
              message={notice.message}
            />
            {onDismissNotice && (
              <button
                type="button"
                aria-label="Dismiss notice"
                onClick={onDismissNotice}
                className="absolute right-3 top-3 rounded-full p-1 text-on-surface-variant transition-colors hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {isSearching && !isLoading && !loadError && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-on-surface-variant" aria-live="polite">
            {usedSemantic && (
              <span className="rounded-full bg-surface-container-high px-3 py-1 text-xs font-medium">
                Showing closest matches
              </span>
            )}
            <span>{theses.length} results</span>
            {searchWarning && <span>{searchWarning}</span>}
          </div>
        )}
        {!isSearching && (
          <div className={`grid min-w-0 gap-5 ${featuredThesis ? "xl:grid-cols-[minmax(0,1fr)_minmax(18rem,360px)]" : ""}`}>
            {featuredThesis && <FeaturedThesisCard thesis={featuredThesis} onViewDetails={onViewDetails} />}
            <SubmissionHealthCard counts={counts} hasError={countsError} />
          </div>
        )}
        {loadError ? (
          <ErrorState title={isSearching ? "Search unavailable" : "Thesis catalog unavailable"} message={loadError} onRetry={onRetry} />
        ) : (
          <ThesisListView
            theses={theses}
            emptyMessage={program || statusFilter !== "None" || isSearching
              ? "No theses match your current filters."
              : "No theses are available yet. New submissions and archived works will appear here."}
            isLoading={isLoading}
            loadingMessage={isSearching ? "Searching theses…" : "Loading theses…"}
            onSelect={onViewDetails ?? onSelectThesis}
            onAction={onThesisAction}
            allowedActions={allowedActions}
            showSubmitter={showSubmitter}
            pendingThesisId={pendingThesisId}
          />
        )}

        {onLoadMore && (
          <div className="flex flex-wrap items-center justify-center gap-3">
            {loadMoreError && <p className="text-sm text-error" role="alert">Couldn't load more theses.</p>}
            <Button type="button" variant="secondary" onClick={onLoadMore} disabled={loadingMore}>
              {loadingMore ? "Loading more…" : loadMoreError ? "Try again" : "Load more theses"}
            </Button>
          </div>
        )}
      </div>
    </PageLayout>
  );

}
