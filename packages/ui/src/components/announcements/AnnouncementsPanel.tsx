import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Calendar,
  Check,
  ChevronRight,
  Megaphone,
  Plus,
  Search,
  SearchX,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Button } from "../Button";
import { Input } from "../Input";
import { Dropdown } from "../common/Dropdown";
import { formatDate } from "@monteai/utils";
import { AnnouncementView, type AnnouncementDetail } from "./AnnouncementView";
import { PostAnnouncementPanel, type AnnouncementFormValues } from "./PostAnnouncementPanel";
import { getAnnouncementPermissions, type UserRole } from "./permissions";
import type { Institute } from "./institutes";
import { useAnnouncements } from "@monteai/hooks";
import type { AnnouncementService } from "@monteai/api";
import type { AnnouncementResponseDto } from "@monteai/types";
import { AnnouncementCategoryIcon } from "./AnnouncementCategoryIcon";
import {
  PRIORITY_BADGE_CLASS,
  PRIORITY_DOT_CLASS,
  PRIORITY_TILE_CLASS,
  initials,
  type AnnouncementPriority,
} from "./presentation";

interface AnnouncementsPanelProps {
  role: UserRole;
  userInstitute?: Institute;
  currentUserId?: string;
  announcementService: AnnouncementService;
}

type PriorityFilter = "None" | AnnouncementPriority;
type ScopeFilter = "All" | "Mine";

function toLocalDate(iso?: string): string {
  if (!iso) return "";

  const parsed = new Date(iso);

  if (Number.isNaN(parsed.getTime())) return "";

  const month = `${parsed.getMonth() + 1}`.padStart(2, "0");
  const day = `${parsed.getDate()}`.padStart(2, "0");

  return `${parsed.getFullYear()}-${month}-${day}`;
}

function mapAnnouncement(announcement: AnnouncementResponseDto): AnnouncementDetail {
  const priority = announcement.priority;

  return {
    id: announcement.id,
    subject: announcement.subject,
    category: announcement.category,
    institute: announcement.institute,
    authorId: announcement.author?.id ?? "",
    postedBy: announcement.author?.fullName ?? "Unknown",
    date: toLocalDate(announcement.createdAt),
    priority,
    priorityClass: PRIORITY_BADGE_CLASS[priority],
    body: announcement.content,
    attachmentUrls: announcement.attachmentUrls ?? [],
    lastEdited: announcement.lastModified
      ? toLocalDate(announcement.lastModified)
      : toLocalDate(announcement.createdAt),
  };
}

function AnnouncementRow({
  item,
  onSelect,
}: {
  item: AnnouncementDetail;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className="group flex w-full items-start gap-4 px-5 py-5 text-left transition-colors hover:bg-surface-container-low focus-visible:bg-surface-container-low focus-visible:outline-none sm:px-6"
      >
        <span
          className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-transform group-hover:scale-105 ${PRIORITY_TILE_CLASS[item.priority]}`}
          aria-hidden="true"
        >
          <AnnouncementCategoryIcon category={item.category} className="h-5 w-5" />
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-on-surface transition-colors group-hover:text-primary">
              {item.subject}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${PRIORITY_BADGE_CLASS[item.priority]}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT_CLASS[item.priority]}`}
                aria-hidden="true"
              />
              {item.priority}
            </span>
          </span>

          <span className="mt-0.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-primary/80">
            {item.category}
          </span>

          <span className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-on-surface-variant">
            {item.body}
          </span>

          <span className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-on-surface-variant">
            <span className="inline-flex items-center gap-1.5">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-[9px] font-semibold text-primary">
                {initials(item.postedBy)}
              </span>
              {item.postedBy}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              {item.institute}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              {formatDate(item.date)}
            </span>
          </span>
        </span>

        <ChevronRight
          className="mt-0.5 h-5 w-5 shrink-0 text-outline transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
          aria-hidden="true"
        />
      </button>
    </li>
  );
}

export function AnnouncementsPanel({
  role,
  userInstitute,
  currentUserId,
  announcementService,
}: AnnouncementsPanelProps) {
  const { announcements: apiAnnouncements, isLoading, isError, refetch } =
    useAnnouncements(announcementService);
  const announcements = useMemo(() => apiAnnouncements.map(mapAnnouncement), [apiAnnouncements]);
  const [isPostAnnouncementOpen, setIsPostAnnouncementOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<AnnouncementDetail | null>(null);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementDetail | null>(null);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("None");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("All");
  const [search, setSearch] = useState("");

  const scopedAnnouncements = announcements.filter((item) => {
    if (role === "ProgramHead" && userInstitute) {
      if (item.institute !== userInstitute && item.institute !== "All") return false;
    }
    if (scopeFilter === "Mine" && currentUserId) {
      return item.authorId === currentUserId;
    }
    return true;
  });

  const filteredAnnouncements = scopedAnnouncements
    .filter((item) => {
      if (priorityFilter !== "None" && item.priority !== priorityFilter) return false;

      const q = search.trim().toLowerCase();
      if (!q) return true;

      return (
        item.subject.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.postedBy.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const listPermissions = getAnnouncementPermissions({ role, userInstitute, currentUserId });
  const activeFilters: { key: "scope" | "priority"; label: string }[] = [
    ...(scopeFilter === "Mine" ? [{ key: "scope" as const, label: "Only my posts" }] : []),
    ...(priorityFilter !== "None"
      ? [{ key: "priority" as const, label: `Priority: ${priorityFilter}` }]
      : []),
  ];
  const activeFilterCount = activeFilters.length + (search.trim() ? 1 : 0);

  const clearAllFilters = () => {
    setSearch("");
    setPriorityFilter("None");
    setScopeFilter("All");
  };

  const handleOpenCreate = () => {
    setEditingAnnouncement(null);
    setIsPostAnnouncementOpen(true);
  };

  const handleClosePanel = () => {
    setIsPostAnnouncementOpen(false);
    setEditingAnnouncement(null);
  };

  const handleSubmitAnnouncement = async (formValues: AnnouncementFormValues) => {
    try {
      if (editingAnnouncement) {
        await announcementService.updateAnnouncement(editingAnnouncement.id, {
          subject: formValues.subject,
          content: formValues.body,
          category: formValues.category,
          priority: formValues.priority,
          attachmentUrls: formValues.attachmentUrls,
        });
      } else {
        await announcementService.createAnnouncement({
          subject: formValues.subject,
          content: formValues.body,
          category: formValues.category,
          priority: formValues.priority,
          attachmentUrls: formValues.attachmentUrls,
        });
      }

      await refetch();

      handleClosePanel();
    } catch (error) {
      console.error(
        editingAnnouncement
          ? "Failed to update announcement:"
          : "Failed to create announcement:",
        error,
      );
    }
  };

  const handleDeleteSelected = async () => {
    if (!selectedAnnouncement) return;

    try {
      await announcementService.deleteAnnouncement(selectedAnnouncement.id);

      setSelectedAnnouncement(null);

      await refetch();
    } catch (error) {
      console.error("Failed to delete announcement:", error);
    }
  };

  const handleEditSelected = () => {
    if (!selectedAnnouncement) return;
    setEditingAnnouncement(selectedAnnouncement);
    setIsPostAnnouncementOpen(true);
  };

  if (selectedAnnouncement) {
    return (
      <>
        <AnnouncementView
          announcement={selectedAnnouncement}
          role={role}
          userInstitute={userInstitute}
          currentUserId={currentUserId}
          onBack={() => setSelectedAnnouncement(null)}
          onEdit={handleEditSelected}
          onDelete={handleDeleteSelected}
        />

        {(listPermissions.canCreate || listPermissions.canEdit) && (
          <PostAnnouncementPanel
            key={`${isPostAnnouncementOpen}-${editingAnnouncement?.subject ?? "new"}`}
            open={isPostAnnouncementOpen}
            initialValues={
              editingAnnouncement
                ? {
                    subject: editingAnnouncement.subject,
                    category: editingAnnouncement.category,
                    priority: editingAnnouncement.priority,
                    body: editingAnnouncement.body,
                    attachmentUrls: editingAnnouncement.attachmentUrls ?? [],
                  }
                : null
            }
            onClose={handleClosePanel}
            onSubmit={handleSubmitAnnouncement}
          />
        )}
      </>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-surface-container-low/60 p-6 lg:p-8" aria-busy="true">
        <div className="mx-auto flex max-w-7xl flex-col gap-6">
          <span className="sr-only" role="status">
            Loading announcements…
          </span>
          <div className="h-44 animate-pulse rounded-3xl border border-outline-variant/60 bg-surface" />
          <div className="overflow-hidden rounded-3xl border border-outline-variant/60 bg-surface">
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="flex gap-4 border-b border-outline-variant/40 px-6 py-5 last:border-b-0"
              >
                <div className="h-11 w-11 shrink-0 animate-pulse rounded-2xl bg-surface-container-high" />
                <div className="flex-1 space-y-2.5">
                  <div className="h-3.5 w-1/3 animate-pulse rounded-full bg-surface-container-high" />
                  <div className="h-3 w-2/3 animate-pulse rounded-full bg-surface-container-high" />
                  <div className="h-3 w-1/2 animate-pulse rounded-full bg-surface-container-high" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-surface-container-low/60 p-6 lg:p-8">
        <div className="mx-auto flex max-w-7xl flex-col items-start gap-4 rounded-3xl border border-error/20 bg-surface p-6 shadow-sm">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-error/10 text-error">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-on-surface">Announcements unavailable</h1>
            <p className="mt-1 text-sm text-on-surface-variant">
              We couldn&apos;t load announcements right now. Check your connection and try again.
            </p>
          </div>
          <Button variant="secondary" className="rounded-full" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-container-low/60 p-6 lg:p-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <section className="relative overflow-hidden rounded-3xl border border-outline-variant/60 bg-surface p-6 shadow-sm sm:p-8">
          <div
            className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-primary/10 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
                <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                Announcements
              </span>
              <h1 className="mt-3 text-3xl font-semibold tracking-tight text-on-surface">
                Campus announcements
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-on-surface-variant">
                Official updates from administrators and program heads across the MonteSkolar
                ecosystem.
              </p>
            </div>

            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-72">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
                  aria-hidden="true"
                />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search announcements"
                  aria-label="Search announcements"
                  className="rounded-full border-outline-variant bg-surface-container-low pl-10 pr-9"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-outline transition-colors hover:text-on-surface"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              {listPermissions.canCreate && (
                <Button
                  className="inline-flex items-center justify-center gap-2 rounded-full whitespace-nowrap"
                  onClick={handleOpenCreate}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New announcement
                </Button>
              )}
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Dropdown
              isOpen={isFilterOpen}
              onOpenChange={setIsFilterOpen}
              placement="bottom-left"
              className="w-72 p-2"
              trigger={
                <button
                  type="button"
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                    activeFilterCount > 0
                      ? "border-primary/40 bg-primary/5 text-primary"
                      : "border-outline-variant bg-surface text-on-surface-variant hover:border-primary/40 hover:text-primary"
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  Filter
                  {activeFilterCount > 0 && (
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-semibold text-on-primary">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
              }
            >
              <div className="px-1 pb-1">
                <p className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-outline">
                  Scope
                </p>
                {(["All", "Mine"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      setScopeFilter(option);
                      setIsFilterOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition-colors ${
                      scopeFilter === option
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-on-surface hover:bg-surface-container-high"
                    }`}
                  >
                    <span>{option === "Mine" ? "Only my posts" : "All announcements"}</span>
                    {scopeFilter === option && <Check className="h-4 w-4" aria-hidden="true" />}
                  </button>
                ))}

                <hr className="my-2 border-outline-variant/40" />

                <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-outline">
                  Priority
                </p>
                {(["None", "Normal", "Important", "Urgent"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      setPriorityFilter(option);
                      setIsFilterOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition-colors ${
                      priorityFilter === option
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-on-surface hover:bg-surface-container-high"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          option === "None" ? "bg-outline-variant" : PRIORITY_DOT_CLASS[option]
                        }`}
                        aria-hidden="true"
                      />
                      {option === "None" ? "Any priority" : option}
                    </span>
                    {priorityFilter === option && <Check className="h-4 w-4" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </Dropdown>

            {activeFilters.map((filter) => (
              <button
                key={filter.key}
                type="button"
                onClick={() =>
                  filter.key === "scope" ? setScopeFilter("All") : setPriorityFilter("None")
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-3 py-1.5 text-xs font-medium text-on-surface-variant transition-colors hover:border-primary/40 hover:text-primary"
              >
                {filter.label}
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ))}

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-semibold text-primary transition-opacity hover:opacity-70"
              >
                Clear all
              </button>
            )}
          </div>

          <p className="text-xs font-medium text-on-surface-variant" aria-live="polite">
            {filteredAnnouncements.length} of {scopedAnnouncements.length} announcements
          </p>
        </div>

        <div className="overflow-hidden rounded-3xl border border-outline-variant/60 bg-surface shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 px-5 py-4 sm:px-6">
            <h2 className="text-base font-semibold text-on-surface">Latest posts</h2>
            <p className="text-xs text-on-surface-variant">Sorted by newest first</p>
          </div>

          {filteredAnnouncements.length > 0 ? (
            <ul className="divide-y divide-outline-variant/40">
              {filteredAnnouncements.map((item) => (
                <AnnouncementRow
                  key={item.id}
                  item={item}
                  onSelect={() => setSelectedAnnouncement(item)}
                />
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-container-high text-outline">
                <SearchX className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-on-surface">No announcements found</p>
                <p className="mt-1 text-sm text-on-surface-variant">
                  {activeFilterCount > 0
                    ? "Try adjusting your search or filters."
                    : "Announcements will appear here once they are posted."}
                </p>
              </div>
              {activeFilterCount > 0 && (
                <Button variant="ghost" className="rounded-full" onClick={clearAllFilters}>
                  Clear search and filters
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {(listPermissions.canCreate || listPermissions.canEdit) && (
        <PostAnnouncementPanel
          key={`${isPostAnnouncementOpen}-${editingAnnouncement?.subject ?? "new"}`}
          open={isPostAnnouncementOpen}
          initialValues={
            editingAnnouncement
              ? {
                  subject: editingAnnouncement.subject,
                  category: editingAnnouncement.category,
                  priority: editingAnnouncement.priority,
                  body: editingAnnouncement.body,
                  attachmentUrls: editingAnnouncement.attachmentUrls ?? [],
                }
              : null
          }
          onClose={handleClosePanel}
          onSubmit={handleSubmitAnnouncement}
        />
      )}
    </div>
  );
}
