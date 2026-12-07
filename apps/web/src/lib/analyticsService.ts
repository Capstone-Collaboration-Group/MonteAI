import { createAnalyticsService } from "@monteai/api";
import { apiClient } from "./firebaseServices";

export const analyticsService = createAnalyticsService(
  apiClient,
  import.meta.env.VITE_USE_MOCK === "true",
);
