import { createAccountService } from "@monteai/api";
import { apiClient } from "./apiClient";

const client = apiClient;

export const accountService = createAccountService(
  client,
  import.meta.env.VITE_USE_MOCK === "true",
);
