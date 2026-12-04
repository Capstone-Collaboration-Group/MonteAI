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
      dto
    );
    return data;
  }
}
