// packages/hooks/src/analytics/useAnalytics.ts
//
// Query & Activity Monitoring reads for the desktop Dashboard.
import { useQuery } from "@tanstack/react-query";
import type { AnalyticsService } from "@monteai/api";
import { TOP_QUERY_LIMIT } from "@monteai/api";

export const analyticsKeys = {
  all: ["analytics"] as const,
  overview: (days: number) => ["analytics", "overview", days] as const,
  suggestions: (limit: number) => ["analytics", "suggestions", limit] as const,
};

/**
 * Rolling-window overview: totals, top queries, top accessed theses.
 * The endpoint is Admin-only on the server, so non-Admin dashboards pass
 * `enabled: false` to render without a guaranteed 403.
 */
export function useAnalyticsOverview(
  analyticsService: AnalyticsService,
  days = 30,
  enabled = true,
) {
  return useQuery({
    queryKey: analyticsKeys.overview(days),
    queryFn: () => analyticsService.getOverview(days),
    staleTime: 60 * 1000,
    enabled,
  });
}

/** Top query strings — chat/home suggestion cards. */
export function useQuerySuggestions(analyticsService: AnalyticsService, limit = TOP_QUERY_LIMIT) {
  return useQuery({
    queryKey: analyticsKeys.suggestions(limit),
    queryFn: () => analyticsService.getSuggestions(limit),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}
