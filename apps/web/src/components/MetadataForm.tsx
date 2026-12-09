import { useId, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button, Input, Textarea } from "@monteai/ui";

export type ThesisMetadata = {
  title: string;
  abstract: string;
  program: string;
  institute: string;
  members: string[];
};

interface MetadataFormProps {
  onNext: (data: ThesisMetadata) => void;
  initialData?: ThesisMetadata;
  program: string;
  institute: string;
  members: string[];
}

export function MetadataForm({ onNext, initialData, program, institute, members }: MetadataFormProps) {
  const [title, setTitle] = useState(initialData?.title ?? "");
  // Initial submissions may not have an abstract yet; the placeholder keeps the
  // record readable until the group supplies one in a revision.
  const [abstract, setAbstract] = useState(initialData?.abstract ?? "N/A");
  const titleId = useId();
  const abstractId = useId();
  const valid = Boolean(title.trim());

  return (
    <form className="space-y-5" onSubmit={(event) => {
      event.preventDefault();
      if (valid) onNext({ title: title.trim(), abstract: abstract.trim() || "N/A", program, institute, members });
    }}>
      <div className="space-y-1.5">
        <label htmlFor={titleId} className="text-sm font-semibold text-on-surface">Thesis title</label>
        <Input
          id={titleId}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Enter the full title of your manuscript"
          maxLength={255}
          required
          className="min-h-11 text-sm"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor={abstractId} className="text-sm font-semibold text-on-surface">Abstract</label>
        <Textarea
          id={abstractId}
          value={abstract}
          onChange={(event) => setAbstract(event.target.value)}
          placeholder="Summarize the purpose, methods, and key findings of your research."
          rows={4}
          helperText="Enter N/A if the abstract isn't ready yet — you can add it in a later revision."
        />
      </div>

      <dl className="grid gap-3 rounded-2xl bg-surface-container-low p-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium text-on-surface-variant">Institute</dt>
          <dd className="mt-1 font-medium wrap-break-word">{institute}</dd>
        </div>
        {program !== "—" && (
          <div>
            <dt className="text-xs font-medium text-on-surface-variant">Program</dt>
            <dd className="mt-1 font-medium wrap-break-word">{program}</dd>
          </div>
        )}
        <div className="sm:col-span-2">
          <dt className="text-xs font-medium text-on-surface-variant">{members.length > 1 ? "Authors" : "Author"}</dt>
          <dd className="mt-1 font-medium wrap-break-word">{members.join(", ") || "—"}</dd>
        </div>
      </dl>

      <div className="flex justify-end pt-1">
        <Button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-xl" disabled={!valid}>
          Continue to upload <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </form>
  );
}
