import type { AxiosInstance } from "axios";
import type {
  CreateManagedAccountDto,
  ManagedAccountResponseDto,
} from "@monteai/types";

import type { AccountService } from "./types";

export class LiveAccountService implements AccountService {
  private readonly client: AxiosInstance;

  constructor(client: AxiosInstance) {
    this.client = client;
  }

  async createAccount(
    dto: CreateManagedAccountDto
  ): Promise<ManagedAccountResponseDto> {
    const { data } = await this.client.post<ManagedAccountResponseDto>(
      "/auth/accounts",
      dto,
      // Firebase user creation + role-table writes; the web client's default
      // 10s request timeout is too tight for this call.
      { timeout: 60_000 }
    );
    return data;
  }
}
