import { createPanelistScheduleService } from "@monteai/api";
import { apiClient } from "./apiClient";

export const panelistScheduleService = createPanelistScheduleService(
  apiClient,
  import.meta.env.VITE_USE_MOCK === "true",
);
