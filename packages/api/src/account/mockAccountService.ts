import type {
  CreateManagedAccountDto,
  ManagedAccountResponseDto,
} from "@monteai/types";
import {
  PRIVACY_NOTICE_VERSION,
  TERMS_AND_CONDITIONS_VERSION,
} from "@monteai/types";

import type { AccountService } from "./types";

/** Shared with the panelist mock so newly created guests appear immediately. */
export const mockManagedAccounts: ManagedAccountResponseDto[] = [];

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const mockAccountService: AccountService = {
  async createAccount(dto: CreateManagedAccountDto) {
    await delay(350);

    const email = dto.email.trim().toLowerCase();
    const duplicate = mockManagedAccounts.some(
      (account) => account.email.toLowerCase() === email
    );
    if (duplicate) {
      throw new Error("An account with this email address already exists.");
    }
    if (!dto.privacyNoticeAccepted || dto.privacyNoticeVersion !== PRIVACY_NOTICE_VERSION) {
      throw new Error("Please accept the current privacy notice before creating the account.");
    }
    if (!dto.termsAccepted || dto.termsVersion !== TERMS_AND_CONDITIONS_VERSION) {
      throw new Error("Please accept the current terms and conditions before creating the account.");
    }

    const now = new Date().toISOString();
    const account: ManagedAccountResponseDto = {
      id: crypto.randomUUID(),
      email,
      firstName: dto.firstName,
      middleInitial: dto.middleInitial,
      lastName: dto.lastName,
      suffix: dto.suffix,
      role: dto.role,
      isActive: true,
      institute: dto.role === "Guest" ? "External" : dto.institute,
      createdAt: now,
      updatedAt: now,
    };

    mockManagedAccounts.push(account);
    return account;
  },
};
