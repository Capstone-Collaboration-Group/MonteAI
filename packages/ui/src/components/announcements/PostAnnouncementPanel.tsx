import { ChevronDown, FileText, Megaphone, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../Button";
import {
  PRIORITY_DOT_CLASS,
  PRIORITY_OPTIONS,
  fileNameFromUrl,
  hostFromUrl,
  type AnnouncementPriority,
} from "./presentation";

const CATEGORY_OPTIONS = [
  "Academic",
  "Research",
  "Thesis Defense",
  "Administrative",
  "Event",
  "Student Affairs",
  "Faculty Affairs",
  "Library",
  "Financial",
  "IT & Technology",
  "General",
] as const;

export type AnnouncementFormValues = {
  subject: string;
  category: string;
  priority: AnnouncementPriority;
  body: string;
  attachmentUrls: string[];
};

interface PostAnnouncementPanelProps {
  open: boolean;
  initialValues?: AnnouncementFormValues | null;
  onClose: () => void;
  onSubmit: (announcement: AnnouncementFormValues) => void | Promise<void>;
}

const PRIORITY_HINTS: Record<AnnouncementPriority, string> = {
  Normal: "Routine update",
  Important: "Needs attention",
  Urgent: "Act now",
};

const BLANK = {
  subject: "",
  category: "",
  priority: "Normal" as AnnouncementPriority,
  body: "",
  attachmentUrls: [] as string[],
};

const labelClass = "text-[11px] font-semibold uppercase tracking-[0.12em] text-on-surface-variant";
const fieldClass =
  "mt-1.5 w-full rounded-xl border border-outline-variant bg-surface-container-low px-3.5 py-2.5 text-sm text-on-surface outline-none transition-colors placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20";

export function PostAnnouncementPanel({
  open,
  initialValues,
  onClose,
  onSubmit,
}: PostAnnouncementPanelProps) {
  const [subject, setSubject] = useState(initialValues?.subject ?? BLANK.subject);
  const [category, setCategory] = useState(initialValues?.category ?? BLANK.category);
  const [priority, setPriority] = useState<AnnouncementPriority>(
    initialValues?.priority ?? BLANK.priority,
  );
  const [body, setBody] = useState(initialValues?.body ?? BLANK.body);
  const [attachmentUrls, setAttachmentUrls] = useState<string[]>(
    initialValues?.attachmentUrls ?? BLANK.attachmentUrls,
  );
  const [urlDraft, setUrlDraft] = useState("");
  const [urlError, setUrlError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isEditing = Boolean(initialValues);
  const isComplete = subject.trim().length > 0 && category.length > 0 && body.trim().length > 0;

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const addAttachmentUrl = () => {
    const value = urlDraft.trim();

    if (!value) return;

    if (/\s/.test(value)) {
      setUrlError("Attachment URL cannot contain spaces.");
      return;
    }

    if (attachmentUrls.includes(value)) {
      setUrlError("This attachment URL is already added.");
      return;
    }

    setAttachmentUrls((current) => [...current, value]);
    setUrlDraft("");
    setUrlError("");
  };

  const removeAttachmentUrl = (url: string) => {
    setAttachmentUrls((current) => current.filter((item) => item !== url));
    setUrlError("");
  };

  const handleSubmit = async () => {
    if (!isComplete || submitting) return;

    setSubmitting(true);
    try {
      await onSubmit({
        subject: subject.trim(),
        category,
        priority,
        body,
        attachmentUrls,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px] transition-opacity duration-300 ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="announcement-panel-title"
        inert={!open}
        className={`fixed inset-y-0 right-0 z-50 flex h-full w-full max-w-md transform flex-col border-l border-outline-variant/60 bg-surface shadow-2xl transition-transform duration-300 sm:max-w-lg ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <header className="flex items-start justify-between gap-4 border-b border-outline-variant/40 px-6 py-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Megaphone className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="announcement-panel-title"
                className="text-lg font-semibold text-on-surface"
              >
                {isEditing ? "Edit announcement" : "New announcement"}
              </h2>
              <p className="mt-0.5 text-sm text-on-surface-variant">
                {isEditing
                  ? "Update the details of this post."
                  : "Broadcast an update to the MonteSkolar community."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="rounded-full p-2 text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <section className="space-y-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-outline">
              Details
            </p>

            <div>
              <label htmlFor="announcement-subject" className={labelClass}>
                Subject
              </label>
              <input
                id="announcement-subject"
                type="text"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="e.g. Call for Research Proposals 2026"
                className={fieldClass}
              />
            </div>

            <div>
              <label htmlFor="announcement-category" className={labelClass}>
                Category
              </label>
              <div className="relative">
                <select
                  id="announcement-category"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className={`${fieldClass} appearance-none pr-10 ${category ? "" : "text-outline"}`}
                >
                  <option value="" disabled>
                    Select category
                  </option>
                  {CATEGORY_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant"
                  aria-hidden="true"
                />
              </div>
            </div>

            <div>
              <p className={labelClass}>Priority</p>
              <div className="mt-1.5 grid grid-cols-3 gap-2" role="group" aria-label="Priority">
                {PRIORITY_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={priority === option}
                    onClick={() => setPriority(option)}
                    className={`flex flex-col items-start gap-1 rounded-xl border px-3 py-2 text-left transition-colors ${
                      priority === option
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-outline-variant bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <span
                        className={`h-2 w-2 rounded-full ${PRIORITY_DOT_CLASS[option]}`}
                        aria-hidden="true"
                      />
                      {option}
                    </span>
                    <span className="text-[10px] font-normal uppercase tracking-wide opacity-70">
                      {PRIORITY_HINTS[option]}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="announcement-body" className={labelClass}>
                Body content
              </label>
              <span className="text-[11px] tabular-nums text-outline">
                {body.length.toLocaleString()} characters
              </span>
            </div>
            <textarea
              id="announcement-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Compose your announcement here…"
              className={`${fieldClass} min-h-[160px] resize-y leading-relaxed`}
            />
          </section>

          <section className="space-y-2">
            <p className={labelClass}>Attachments</p>
            <div className="flex gap-2">
              <input
                type="url"
                value={urlDraft}
                onChange={(event) => {
                  setUrlDraft(event.target.value);
                  setUrlError("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addAttachmentUrl();
                  }
                }}
                placeholder="https://example.com/attachment.pdf"
                aria-label="Attachment URL"
                className="min-w-0 flex-1 rounded-xl border border-outline-variant bg-surface-container-low px-3.5 py-2.5 text-sm text-on-surface outline-none transition-colors placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
              <button
                type="button"
                onClick={addAttachmentUrl}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-outline-variant bg-surface px-3 py-2 text-sm font-medium text-primary transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add
              </button>
            </div>

            {urlError && <p className="text-xs text-error">{urlError}</p>}

            {attachmentUrls.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {attachmentUrls.map((url) => (
                  <li
                    key={url}
                    className="flex items-center gap-3 rounded-xl border border-outline-variant/60 bg-surface-container-low px-3 py-2"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-on-surface">
                        {fileNameFromUrl(url)}
                      </span>
                      <span className="block truncate text-xs text-on-surface-variant">
                        {hostFromUrl(url) || url}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeAttachmentUrl(url)}
                      aria-label={`Remove attachment ${url}`}
                      className="shrink-0 rounded-full p-1.5 text-on-surface-variant transition-colors hover:bg-surface-container hover:text-error"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-on-surface-variant">
                Optional. Attach links to documents, forms, or references.
              </p>
            )}
          </section>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/40 bg-surface px-6 py-4">
          <p className="text-xs text-on-surface-variant">
            {isComplete ? "Ready to publish." : "Subject, category, and body are required."}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="ghost" className="rounded-full" onClick={onClose}>
              Cancel
            </Button>
            <Button
              className="rounded-full"
              disabled={!isComplete || submitting}
              onClick={() => void handleSubmit()}
            >
              {submitting ? "Saving…" : isEditing ? "Save changes" : "Post announcement"}
            </Button>
          </div>
        </footer>
      </aside>
    </>
  );
}
