// packages/ui/src/pages/ThesisCatalogPage.tsx
import { useMemo, useState } from "react";
import { useTheses } from "@monteai/hooks";
import type { ThesisService } from "@monteai/api";
import { toThesisSummary } from "@monteai/types";
import type { ThesisActionType, ThesisProgram } from "@monteai/types";
import { ThesisCatalog, ThesisCatalogSkeleton } from "../components/Thesis";
import type { CatalogNotice } from "../components/Thesis";
import { ErrorState } from "../components/common";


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
  // Controlled institute filter: seeded once from the profile's institute and
  // then owned here so switching chips refetches via useTheses' query key.
  const [program, setProgram] = useState<ThesisProgram | null>(initialProgram);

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

  if (isLoading) {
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
      searchTheses={(query, mode) => thesisService.searchTheses(query, mode)}
      program={program}
      onProgramChange={setProgram}
      showSubmitter={showSubmitter}
      // onFilterClick={onFilterClick}
    />
  );
}