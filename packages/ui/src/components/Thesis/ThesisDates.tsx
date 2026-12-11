import type { ThesisSummary } from "@monteai/types";
import { formatDate } from "@monteai/utils";

export function ThesisDates({ thesis }: { thesis: ThesisSummary }) {
  return (
    <>
      {thesis.publicationYear && <div>Publication year: {thesis.publicationYear}</div>}
      {thesis.submittedAt && <div>Submitted: {formatDate(thesis.submittedAt)}</div>}
      {thesis.updatedAt && <div>Last updated: {formatDate(thesis.updatedAt)}</div>}
      {!thesis.submittedAt && !thesis.updatedAt && thesis.submittedDate && (
        <div>Record date: {formatDate(thesis.submittedDate)}</div>
      )}
    </>
  );
}
