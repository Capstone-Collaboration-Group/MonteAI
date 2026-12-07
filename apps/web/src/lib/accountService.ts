import { createAccountService } from "@monteai/api";
import { apiClient } from "./firebaseServices";

export const accountService = createAccountService(
  apiClient,
  import.meta.env.VITE_USE_MOCK === "true",
);
