// packages/ui/src/pages/DashboardPage.tsx
//
// Admin / Program Head overview. The metric cards use the aggregate counts
// endpoint; the monitoring card is Admin-only because GET /analytics/overview
// is [Authorize(Roles = "Admin")] on the server. Non-Admin dashboards pass
// canViewAnalytics={false} so the card is never rendered (and no request is
// made) instead of surfacing a guaranteed 403.
import { useMemo, useState } from "react";
import type { AnalyticsService, ThesisService } from "@monteai/api";
import { TOP_QUERY_LIMIT } from "@monteai/api";
import { useAnalyticsOverview, useTheses, useThesisCounts } from "@monteai/hooks";
import { toThesisSummary } from "@monteai/types";
import {
  ArrowRight,
  BadgeCheck,
  Clock3,
  Database,
  Eye,
  FileText,
  MessageSquare,
  Search,
  TrendingUp,
} from "lucide-react";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { EmptyState, PageHeader } from "../components/common";
import type { StatusFilter } from "../components/Thesis/catalogFilters";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

/** Rolling windows offered by the monitoring section. */
const RANGE_OPTIONS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
] as const;

export interface DashboardPageProps {
  thesisService: ThesisService;
  analyticsService: AnalyticsService;
  /** Admin-only: GET /analytics/overview rejects Program Heads. */
  canViewAnalytics?: boolean;
  eyebrow?: string;
  /** An explicit status, including "None", starts a fresh catalog view. */
  onBrowseTheses?: (status?: StatusFilter) => void;
  onOpenSchedule?: () => void;
  onOpenThesis?: (thesisId: string) => void;
}

export function DashboardPage({
  thesisService,
  analyticsService,
  canViewAnalytics = false,
  eyebrow = "Administrator dashboard",
  onBrowseTheses,
  onOpenSchedule,
  onOpenThesis,
}: DashboardPageProps) {
  // Recent-records table only — the metric cards use the aggregate endpoint
  // below so their numbers cover the whole catalog, not this page.
  const {
    theses: rawTheses,
    isLoading: thesesLoading,
    isError: thesesError,
    refetch: refetchTheses,
  } = useTheses(thesisService);
  const theses = useMemo(() => rawTheses.map(toThesisSummary), [rawTheses]);

  // Dashboard totals: GET /thesis/counts runs ONE grouped SQL query
  // server-side (total / awaiting review / approved or scheduled / indexed).
  const {
    counts,
    isLoading: countsLoading,
    isError: countsError,
    refetch: refetchCounts,
  } = useThesisCounts(thesisService);

  // Query & Activity Monitoring — rolling-window analytics (Admin only).
  const [rangeDays, setRangeDays] = useState<number>(30);
  const {
    data: overview,
    isLoading: overviewLoading,
    isError: overviewError,
    refetch: refetchOverview,
  } = useAnalyticsOverview(analyticsService, rangeDays, canViewAnalytics);

  const topQueries = overview?.topQueries.slice(0, TOP_QUERY_LIMIT) ?? [];

  const browseCatalog = onBrowseTheses ? () => onBrowseTheses() : undefined;
  const metrics = [
    {
      title: "Theses returned",
      value: counts?.total,
      detail: "All records in the catalog",
      icon: FileText,
      accent: "bg-primary/10 text-primary",
      actionLabel: "View all theses",
      action: onBrowseTheses && (() => onBrowseTheses("None")),
    },
    {
      title: "Awaiting review",
      value: counts?.awaitingReview,
      detail: "Pending, under review or revision requested",
      icon: Clock3,
      accent: "bg-amber-100 text-amber-700",
      actionLabel: "View pending theses",
      action: onBrowseTheses && (() => onBrowseTheses("pending")),
    },
    {
      title: "Approved or scheduled",
      value: counts?.approvedOrScheduled,
      detail: "Cleared or defense booked, not yet indexed",
      icon: BadgeCheck,
      accent: "bg-status-approved/10 text-status-approved",
      actionLabel: "Open schedule",
      action: onOpenSchedule,
    },
    {
      title: "Indexed",
      value: counts?.indexed,
      detail: "Available to AI retrieval",
      icon: Database,
      accent: "bg-blue-100 text-blue-700",
      actionLabel: "View indexed theses",
      action: onBrowseTheses && (() => onBrowseTheses("indexed")),
    },
  ];

  const recentTheses = useMemo(
    () =>
      [...theses].sort(
        (a, b) =>
          new Date(b.submittedDate).getTime() - new Date(a.submittedDate).getTime(),
      ).slice(0, 5),
    [theses],
  );

  return (
    <div className="min-h-full bg-surface-container-low/60 p-6 lg:p-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <PageHeader
          eyebrow={eyebrow}
          title="Overview"
          actions={
            <Button
              type="button"
              variant="secondary"
              className="rounded-full"
              onClick={browseCatalog}
            >
              <span className="flex items-center gap-2">
                Browse theses <ArrowRight className="h-4 w-4" />
              </span>
            </Button>
          }
        />

        <p className="text-sm text-on-surface-variant">
          Counts are institution-wide totals for every thesis record in the catalog, not just the most recent page.
        </p>

        {countsError || thesesError ? (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-error/30 bg-error-container/40 p-4 text-sm text-on-surface sm:flex-row sm:items-center sm:justify-between"
          >
            <p>Thesis data could not be loaded. Check the server connection and try again.</p>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                void refetchCounts();
                void refetchTheses();
              }}
            >
              Retry
            </Button>
          </div>
        ) : null}

        <section
          aria-label="Thesis overview metrics"
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {metrics.map((item) => {
            const Icon = item.icon;
            return (
              <Card
                key={item.title}
                className={`relative p-5 ${item.action ? "transition-colors hover:border-primary/50 hover:bg-surface focus-within:border-primary" : ""}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className={`rounded-xl p-3 ${item.accent}`}>
                    <Icon aria-hidden="true" className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-surface-container-low px-2 py-1 text-[11px] font-semibold text-on-surface-variant">
                    Live data
                  </span>
                </div>
                <h3 className="mt-6 text-3xl font-semibold text-on-surface">
                  {countsLoading || counts === null ? "—" : item.value}
                </h3>
                <p className="mt-1 text-sm font-medium text-on-surface">{item.title}</p>
                <p className="mt-1 text-xs text-on-surface-variant">{item.detail}</p>
                {item.action && (
                  <button
                    type="button"
                    aria-label={`${item.title}: ${item.actionLabel}`}
                    onClick={item.action}
                    className="group flex w-full cursor-pointer items-center gap-1.5 pt-4 text-left text-xs font-semibold text-primary after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-primary"
                  >
                    {item.actionLabel}
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </button>
                )}
              </Card>
            );
          })}
        </section>

        {/* ── Query & Activity Monitoring (Admin only) ── */}
        {canViewAnalytics && (
          <Card className="overflow-hidden p-0">
            <div className="flex flex-col gap-3 border-b border-outline-variant/60 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-semibold text-on-surface">
                  <TrendingUp aria-hidden="true" className="h-5 w-5 text-primary" />
                  Query &amp; Activity Monitoring
                </h3>
                <p className="text-sm text-on-surface-variant">
                  Chat and catalog activity recorded over the last {rangeDays} days
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-full bg-surface-container-low p-1">
                {RANGE_OPTIONS.map((option) => (
                  <button
                    key={option.days}
                    type="button"
                    onClick={() => setRangeDays(option.days)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      rangeDays === option.days
                        ? "bg-primary text-on-primary"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {overviewError ? (
              <div
                role="alert"
                className="flex flex-col gap-3 rounded-none border-b border-error/30 bg-error-container/40 p-4 text-sm text-on-surface sm:flex-row sm:items-center sm:justify-between"
              >
                <p>Activity data could not be loaded. Check the server connection and try again.</p>
                <Button type="button" variant="secondary" onClick={() => void refetchOverview()}>
                  Retry
                </Button>
              </div>
            ) : null}

            <div className="p-6">
              {/* Three stats only — downloads are never shown: users/students
                  may not download theses, so the server records no download
                  events at all. */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[
                  {
                    title: "Chat queries",
                    value: overview?.totals.queries,
                    icon: MessageSquare,
                    accent: "bg-primary/10 text-primary",
                  },
                  {
                    title: "Catalog searches",
                    value: overview?.totals.searches,
                    icon: Search,
                    accent: "bg-blue-100 text-blue-700",
                  },
                  {
                    title: "Thesis views",
                    value: overview?.totals.views,
                    icon: Eye,
                    accent: "bg-amber-100 text-amber-700",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="rounded-xl border border-outline-variant/50 bg-surface/70 p-4"
                    >
                      <div className={`mb-3 w-fit rounded-lg p-2 ${item.accent}`}>
                        <Icon aria-hidden="true" className="h-4 w-4" />
                      </div>
                      <p className="text-2xl font-semibold text-on-surface">
                        {overviewLoading ? "—" : (item.value ?? 0)}
                      </p>
                      <p className="mt-0.5 text-xs text-on-surface-variant">{item.title}</p>
                    </div>
                  );
                })}
              </div>

              {overviewLoading ? (
                <p role="status" className="mt-6 text-sm text-on-surface-variant">
                  Loading activity…
                </p>
              ) : (
                <div className="mt-6 grid gap-6 lg:grid-cols-2">
                  <div>
                    <h4 className="text-sm font-semibold text-on-surface">Top 3 queries</h4>
                    <p className="mt-0.5 text-xs text-on-surface-variant">
                      Most frequent research questions and catalog searches
                    </p>
                    {topQueries.length > 0 ? (
                      <ol className="mt-3 flex flex-col divide-y divide-outline-variant/40">
                        {topQueries.map((query, index) => (
                          <li
                            key={`${query.query}-${index}`}
                            className="flex items-center gap-3 py-2.5 text-sm"
                          >
                            <span className="w-6 shrink-0 text-xs font-semibold text-on-surface-variant">
                              {index + 1}
                            </span>
                            <span className="flex-1 truncate text-on-surface" title={query.query}>
                              {query.query}
                            </span>
                            <span className="shrink-0 rounded-full bg-surface-container-low px-2 py-0.5 text-xs font-semibold text-on-surface-variant">
                              {query.count}
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="mt-3 text-sm text-on-surface-variant">
                        No eligible research queries in this window yet.
                      </p>
                    )}
                  </div>

                  <div>
                    <h4 className="text-sm font-semibold text-on-surface">Top accessed studies</h4>
                    <p className="mt-0.5 text-xs text-on-surface-variant">
                      Most viewed and downloaded theses
                    </p>
                    {overview && overview.topTheses.length > 0 ? (
                      <ol className="mt-3 flex flex-col divide-y divide-outline-variant/40">
                        {overview.topTheses.map((thesis, index) => (
                          <li
                            key={`${thesis.thesisId}-${index}`}
                            className="flex items-center gap-3 py-2.5 text-sm"
                          >
                            <span className="w-6 shrink-0 text-xs font-semibold text-on-surface-variant">
                              {index + 1}
                            </span>
                            <button
                              type="button"
                              className="flex-1 truncate text-left text-on-surface hover:text-primary focus-visible:underline"
                              title={thesis.title}
                              onClick={() => onOpenThesis?.(thesis.thesisId)}
                            >
                              {thesis.title}
                            </button>
                            <span className="shrink-0 rounded-full bg-surface-container-low px-2 py-0.5 text-xs font-semibold text-on-surface-variant">
                              {thesis.count}
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="mt-3 text-sm text-on-surface-variant">
                        No thesis activity recorded in this window yet.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </Card>
        )}

        <Card className="overflow-hidden p-0">
          <div className="flex flex-col gap-3 border-b border-outline-variant/60 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-lg font-semibold text-on-surface">Recent thesis records</h3>
              <p className="text-sm text-on-surface-variant">
                Latest submission dates from the catalog page
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              className="rounded-full"
              onClick={browseCatalog}
            >
              View catalog
            </Button>
          </div>

          {thesesLoading ? (
            <p role="status" className="p-6 text-sm text-on-surface-variant">
              Loading thesis records…
            </p>
          ) : thesesError ? (
            <p className="p-6 text-sm text-on-surface-variant">
              Recent records are unavailable until the server responds.
            </p>
          ) : recentTheses.length === 0 ? (
            <EmptyState
              className="m-6"
              icon={<FileText aria-hidden="true" className="h-10 w-10" />}
              title="No thesis records yet"
              description="When theses are submitted or archived, the latest records will appear here."
              action={
                <Button type="button" onClick={browseCatalog}>
                  Open thesis catalog
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] border-collapse text-left">
                <thead>
                  <tr className="bg-surface-container-low text-[11px] font-semibold uppercase tracking-wide text-outline">
                    <th className="px-6 py-4">Thesis title</th>
                    <th className="px-6 py-4">Authors</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="whitespace-nowrap px-6 py-4">Submitted</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTheses.map((thesis) => (
                    <tr
                      key={thesis.id}
                      className="border-t border-outline-variant/40 bg-surface/70 hover:bg-surface-container-low"
                    >
                      <td className="px-6 py-4 text-sm font-semibold text-on-surface">
                        <button
                          type="button"
                          className="text-left hover:text-primary focus-visible:underline"
                          onClick={() => onOpenThesis?.(thesis.id)}
                        >
                          {thesis.title}
                        </button>
                      </td>
                      <td className="px-6 py-4 text-sm text-on-surface-variant">
                        {thesis.authors.length > 0 ? thesis.authors.join(", ") : "—"}
                      </td>
                      <td className="px-6 py-4 text-sm capitalize text-on-surface-variant">
                        {thesis.status}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-sm text-on-surface-variant">
                        {Number.isNaN(new Date(thesis.submittedDate).getTime())
                          ? "—"
                          : dateFormatter.format(new Date(thesis.submittedDate))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
