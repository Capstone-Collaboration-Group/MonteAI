import {
  ArrowLeft,
  Building2,
  Calendar,
  Clock3,
  ExternalLink,
  FileText,
  Paperclip,
  Pencil,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { Button } from "../Button";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { formatDate } from "@monteai/utils";
import { getAnnouncementPermissions, type UserRole } from "./permissions";
import { AnnouncementCategoryIcon } from "./AnnouncementCategoryIcon";
import {
  PRIORITY_BADGE_CLASS,
  PRIORITY_DOT_CLASS,
  fileNameFromUrl,
  hostFromUrl,
  initials,
  type AnnouncementPriority,
} from "./presentation";

type Priority = AnnouncementPriority;

export type AnnouncementDetail = {
  id: string;
  subject: string;
  category: string;
  institute: string;
  authorId: string;
  postedBy: string;
  date: string;
  priority: Priority;
  body: string;
  attachmentUrls: string[];
  lastEdited: string;
  priorityClass?: string;
};

interface AnnouncementViewProps {
  announcement: AnnouncementDetail;
  role: UserRole;
  userInstitute?: string;
  currentUserId?: string;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function AnnouncementView({
  announcement,
  role,
  userInstitute,
  currentUserId,
  onBack,
  onEdit,
  onDelete,
}: AnnouncementViewProps) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showEditConfirm, setShowEditConfirm] = useState(false);

  const permissions = getAnnouncementPermissions({
    role,
    userInstitute,
    announcementInstitute: announcement.institute,
    currentUserId,
    announcementAuthorId: announcement.authorId,
  });

  const attachments = announcement.attachmentUrls ?? [];
  const wasEdited = Boolean(announcement.lastEdited) && announcement.lastEdited !== announcement.date;
  const wordCount = announcement.body.trim().split(/\s+/).filter(Boolean).length;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 200));

  return (
    <div className="min-h-screen bg-surface-container-low/60 p-6 lg:p-8">
      <div className="mx-auto flex max-w-4xl flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="ghost"
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-full pl-2.5 pr-4"
            onClick={onBack}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to announcements
          </Button>

          {(permissions.canEdit || permissions.canDelete) && (
            <div className="flex flex-wrap items-center gap-2">
              {permissions.canEdit && (
                <Button
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-full"
                  onClick={() => setShowEditConfirm(true)}
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Edit
                </Button>
              )}
              {permissions.canDelete && (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-error/30 px-4 py-2 text-sm font-medium text-error transition-colors hover:bg-error/10"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete
                </button>
              )}
            </div>
          )}
        </div>

        <article className="overflow-hidden rounded-3xl border border-outline-variant/60 bg-surface shadow-sm">
          <header className="relative overflow-hidden border-b border-outline-variant/40 bg-gradient-to-br from-primary/10 via-primary/5 to-transparent p-6 sm:p-8">
            <div
              className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-primary/10 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
                  <AnnouncementCategoryIcon
                    category={announcement.category}
                    className="h-3.5 w-3.5"
                  />
                  {announcement.category}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${PRIORITY_BADGE_CLASS[announcement.priority]}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT_CLASS[announcement.priority]}`}
                    aria-hidden="true"
                  />
                  {announcement.priority} priority
                </span>
              </div>

              <h1 className="mt-4 text-3xl font-semibold leading-tight tracking-tight text-on-surface sm:text-4xl">
                {announcement.subject}
              </h1>

              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-on-surface-variant">
                <span className="inline-flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-on-primary">
                    {initials(announcement.postedBy)}
                  </span>
                  <span className="font-medium text-on-surface">{announcement.postedBy}</span>
                </span>
                <span className="hidden h-4 w-px bg-outline-variant sm:block" aria-hidden="true" />
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                  {announcement.institute}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4" aria-hidden="true" />
                  {formatDate(announcement.date)}
                </span>
              </div>
            </div>
          </header>

          <div className="px-6 py-6 sm:px-8 sm:py-8">
            <div className="whitespace-pre-line text-[15px] leading-7 text-on-surface/90">
              {announcement.body}
            </div>

            {attachments.length > 0 && (
              <section className="mt-8">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-on-surface">
                  <Paperclip className="h-4 w-4 text-primary" aria-hidden="true" />
                  Attachments
                  <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] font-semibold text-on-surface-variant">
                    {attachments.length}
                  </span>
                </h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {attachments.map((url) => (
                    <li key={url}>
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer noopener"
                        title={url}
                        className="group flex items-center gap-3 rounded-2xl border border-outline-variant/60 bg-surface-container-low px-4 py-3 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-surface hover:shadow-sm"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                          <FileText className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-on-surface">
                            {fileNameFromUrl(url)}
                          </span>
                          <span className="block truncate text-xs text-on-surface-variant">
                            {hostFromUrl(url) || "External link"}
                          </span>
                        </span>
                        <ExternalLink
                          className="h-4 w-4 shrink-0 text-outline transition-colors group-hover:text-primary"
                          aria-hidden="true"
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/40 px-6 py-4 text-xs text-on-surface-variant sm:px-8">
            <span className="inline-flex items-center gap-1.5">
              <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
              {wasEdited
                ? `Last edited ${formatDate(announcement.lastEdited)}`
                : `Posted ${formatDate(announcement.date)}`}
            </span>
            <span>
              {wordCount.toLocaleString()} {wordCount === 1 ? "word" : "words"} · ~{readingMinutes} min
              read
            </span>
          </footer>
        </article>
      </div>

      <ConfirmDialog
        open={showDeleteConfirm}
        title="Delete announcement?"
        description="This action cannot be undone. Are you sure you want to delete this announcement?"
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => {
          setShowDeleteConfirm(false);
          onDelete();
        }}
        onCancel={() => setShowDeleteConfirm(false)}
      />

      <ConfirmDialog
        open={showEditConfirm}
        title="Edit announcement?"
        description="This will open the announcement editor so you can update the details."
        confirmLabel="Confirm Edit"
        variant="success"
        onConfirm={() => {
          setShowEditConfirm(false);
          onEdit();
        }}
        onCancel={() => setShowEditConfirm(false)}
      />
    </div>
  );
}
