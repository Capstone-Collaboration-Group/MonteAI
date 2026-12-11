import type { ThesisCountsDto } from "@monteai/types";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

interface SubmissionHealthCardProps {
  counts: ThesisCountsDto | null;
  hasError?: boolean;
}

interface IndexedYearPoint {
  year: number;
  count: number;
}

interface IndexedYearTooltipProps {
  active?: boolean;
  payload?: readonly { payload?: IndexedYearPoint }[];
}

/**
 * Themed replacement for the recharts default tooltip. The default paints a
 * white box and colours the value with the line's `currentColor`, which on
 * this `bg-primary` card is white — the number rendered invisibly. This keeps
 * the figure readable in both light and dark themes.
 */
function IndexedYearTooltip({ active, payload }: IndexedYearTooltipProps) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;

  return (
    <div className="rounded-xl border border-outline-variant bg-surface-container-high px-3 py-2 text-on-surface shadow-lg">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-on-surface-variant">
        {point.year}
      </p>
      <p className="mt-0.5 text-sm font-semibold tabular-nums">
        {point.count.toLocaleString()} indexed
      </p>
    </div>
  );
}

export function SubmissionHealthCard({ counts, hasError = false }: SubmissionHealthCardProps) {
  const yearlyData = counts?.indexedByYear ?? [];
  const hasYearlyData = yearlyData.length > 0;
  const indexedRate = counts?.total ? Math.round(100 * counts.indexed / counts.total) : 0;
  const chartSummary = hasYearlyData
    ? `Indexed theses by year: ${yearlyData
        .map((point) => `${point.year}, ${point.count}`)
        .join("; ")}.`
    : undefined;

  return (
    <section aria-label="Submission health" className="flex h-full min-w-0 flex-col rounded-2xl bg-primary p-6 text-on-primary">
      <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-on-primary/75">
        Submission Health
      </h2>

      <p className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-sans text-4xl font-semibold leading-none tabular-nums">
          {counts ? counts.indexed.toLocaleString() : "—"}
        </span>
        <span className="font-sans text-base font-normal text-on-primary/75">
          indexed theses
        </span>
      </p>

      <p className="mt-3 text-sm leading-relaxed text-on-primary/85" aria-live="polite">
        {counts ? `${indexedRate}% of ${counts.total.toLocaleString()} theses you can view across all institutes.`
          : hasError ? "Repository totals are unavailable right now." : "Loading repository totals…"}
      </p>

      {hasYearlyData ? (
        <div className="mt-auto pt-6">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-xs font-medium text-on-primary/85">Indexed by year</p>
            <p className="text-[11px] text-on-primary/60">
              {yearlyData.length === 1 ? "1 year on record" : `${yearlyData.length} years on record`}
            </p>
          </div>
          <div className="h-36 min-w-0" role="img" aria-label={chartSummary}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <LineChart data={yearlyData} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid
                  vertical={false}
                  stroke="currentColor"
                  strokeOpacity={0.18}
                  strokeDasharray="3 4"
                />
                <XAxis
                  dataKey="year"
                  tick={{ fontSize: 11, fill: "currentColor" }}
                  tickLine={false}
                  axisLine={{ stroke: "currentColor", strokeOpacity: 0.3 }}
                  tickMargin={6}
                  interval="preserveStartEnd"
                  minTickGap={12}
                />
                <YAxis
                  width={36}
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: "currentColor" }}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={4}
                />
                <Tooltip
                  content={<IndexedYearTooltip />}
                  cursor={{ stroke: "currentColor", strokeOpacity: 0.35, strokeDasharray: "4 4" }}
                  wrapperStyle={{ outline: "none" }}
                />
                <Line
                  type="monotone"
                  name="Indexed theses"
                  dataKey="count"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  dot={{ r: 3, fill: "currentColor", strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: "currentColor", strokeWidth: 0 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : counts ? (
        <p className="mt-auto pt-6 text-xs leading-relaxed text-on-primary/60">
          Yearly indexing history will appear once theses are indexed.
        </p>
      ) : null}
    </section>
  );
}
