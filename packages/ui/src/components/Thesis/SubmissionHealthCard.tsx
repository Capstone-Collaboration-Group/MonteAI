import type { ThesisCountsDto } from "@monteai/types";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

interface SubmissionHealthCardProps {
  counts: ThesisCountsDto | null;
  hasError?: boolean;
}

export function SubmissionHealthCard({ counts, hasError = false }: SubmissionHealthCardProps) {
  const yearlyData = counts?.indexedByYear ?? [];
  const indexedRate = counts?.total ? Math.round(100 * counts.indexed / counts.total) : 0;

  return (
    <section aria-label="Submission health" className="flex h-full min-w-0 flex-col rounded-2xl bg-primary p-6 text-on-primary">
      <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-on-primary/75">
        Submission Health
      </h2>

      <p className="mt-3 font-sans text-4xl font-semibold leading-none text-on-primary">
        {counts?.indexed.toLocaleString() ?? "—"}
        <span className="ml-2 align-middle text-base font-sans font-normal text-on-primary/75">
          indexed theses
        </span>
      </p>

      <p className="mt-3 text-sm leading-relaxed text-on-primary/85" aria-live="polite">
        {counts ? `${indexedRate}% of ${counts.total.toLocaleString()} theses you can view across all institutes.`
          : hasError ? "Repository totals are unavailable right now." : "Loading repository totals…"}
      </p>

      {yearlyData.length > 0 && (
        <div className="mt-auto pt-5">
          <p className="mb-2 text-xs font-medium text-on-primary/85">Indexed by year</p>
          <div className="h-32 min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <LineChart data={yearlyData}>
                <XAxis dataKey="year" tick={{ fontSize: 11 }} stroke="currentColor" />
                <YAxis width={28} allowDecimals={false} tick={{ fontSize: 11 }} stroke="currentColor" />
                <Tooltip />
                <Line type="monotone" name="Indexed theses" dataKey="count" stroke="currentColor" strokeWidth={2} dot />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
}
