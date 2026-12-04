import type { AxiosInstance } from "axios";
import { mockAccountService } from "./mockAccountService";
import { LiveAccountService } from "./accountService";
import type { AccountService } from "./types";

export function createAccountService(
  client: AxiosInstance,
  useMock: boolean
): AccountService {
  return useMock ? mockAccountService : new LiveAccountService(client);
}

export type { AccountService } from "./types";
export { mockAccountService, mockManagedAccounts } from "./mockAccountService";
export { LiveAccountService } from "./accountService";
