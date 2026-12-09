import { useRef, useState } from "react";
import { Button } from "@monteai/ui";
import { ArrowRight, FileText, UploadCloud } from "lucide-react";

interface UploadThesisDocumentProps {
  file: File | null;
  onFileChange: (file: File | null) => void;
  backLabel: string;
  onBack: () => void;
  onNext: () => void;
}

const MAX_FILE_SIZE_MB = 25;

function formatFileSize(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UploadThesisDocument({ file, onFileChange, backLabel, onBack, onNext }: UploadThesisDocumentProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (selected: File | null) => {
    if (!selected) return;
    if (selected.type !== "application/pdf" || !selected.name.toLowerCase().endsWith(".pdf")) {
      setFileError("Choose a PDF file.");
      return;
    }
    if (selected.size === 0) {
      setFileError("This PDF is empty. Choose a different file.");
      return;
    }
    if (selected.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      setFileError(`The PDF must be ${MAX_FILE_SIZE_MB} MB or smaller.`);
      return;
    }
    setFileError("");
    onFileChange(selected);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    handleFile(event.dataTransfer.files?.[0] ?? null);
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border-2 border-dashed transition-colors ${
          isDragging
            ? "border-primary bg-primary/10"
            : "border-outline-variant/80 bg-surface-container-low hover:border-primary/60"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(event) => {
            handleFile(event.currentTarget.files?.[0] ?? null);
            event.currentTarget.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="group flex w-full cursor-pointer flex-col items-center gap-2 rounded-2xl px-4 py-7 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:py-9"
        >
          <span className="mb-1 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5">
            <UploadCloud className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold text-primary">{file ? "Choose a different PDF" : "Choose a PDF"}</span>
          <span className="text-xs text-on-surface-variant">Or drop your manuscript here · Up to {MAX_FILE_SIZE_MB} MB</span>
        </button>
      </div>

      {fileError && <p className="text-sm text-error" role="alert">{fileError}</p>}

      {file && (
        <div className="flex items-center gap-3 rounded-xl bg-primary/8 px-3 py-2 sm:px-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-on-surface wrap-break-word">{file.name}</p>
              <p className="text-xs text-on-surface-variant">{formatFileSize(file.size)}</p>
          </div>
          <Button type="button" variant="ghost" className="min-h-11 px-2 text-xs text-error" onClick={() => {
            setFileError("");
            onFileChange(null);
          }}>
            Remove
          </Button>
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" className="min-h-11 rounded-xl" onClick={onBack}>
          {backLabel}
        </Button>
        <Button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl" onClick={onNext} disabled={!file || !!fileError}>
          Review submission <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
