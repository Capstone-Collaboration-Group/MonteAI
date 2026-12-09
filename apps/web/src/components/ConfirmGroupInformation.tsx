import { Button, Spinner } from "@monteai/ui";
import { FileText, Send } from "lucide-react";
import type { ThesisMetadata } from "./MetadataForm";

interface ConfirmGroupInformationProps {
  metadata?: ThesisMetadata;
  file: File;
  mode?: "initial" | "revision";
  isSubmitting: boolean;
  onBack: () => void;
  onSubmit: () => void;
}

function formatFileSize(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ConfirmGroupInformation({
  metadata,
  file,
  mode = "initial",
  isSubmitting,
  onBack,
  onSubmit,
}: ConfirmGroupInformationProps) {
  return (
    <div className="space-y-5">
      {metadata && (
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium text-on-surface-variant">Thesis title</dt>
            <dd className="mt-1 text-base font-semibold wrap-break-word">{metadata.title}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-on-surface-variant">Institute</dt>
            <dd className="mt-1 font-medium">{metadata.institute}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-on-surface-variant">{metadata.members.length > 1 ? "Authors" : "Author"}</dt>
            <dd className="mt-1 font-medium wrap-break-word">{metadata.members.join(", ") || "—"}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium text-on-surface-variant">Abstract</dt>
            <dd className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap wrap-break-word">{metadata.abstract}</dd>
          </div>
        </dl>
      )}

      <div className="flex items-center gap-3 rounded-2xl bg-primary/8 p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <FileText className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold wrap-break-word">{file.name}</p>
          <p className="text-xs text-on-surface-variant">PDF manuscript · {formatFileSize(file.size)}</p>
        </div>
      </div>

      <p className="text-sm leading-relaxed text-on-surface-variant">
        {mode === "revision"
          ? "Make sure the attachment is the revised version you want the reviewers to see."
          : "Check the details and attachment. After you submit, the manuscript will enter review."}
      </p>

      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" className="min-h-11 rounded-xl" onClick={onBack} disabled={isSubmitting}>
          Back to upload
        </Button>
        <Button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl" onClick={onSubmit} disabled={isSubmitting}>
          {isSubmitting ? <Spinner size="sm" /> : <Send className="h-4 w-4" aria-hidden="true" />}
          {isSubmitting ? "Submitting…" : mode === "revision" ? "Submit revised version" : "Submit manuscript"}
        </Button>
      </div>
    </div>
  );
}
