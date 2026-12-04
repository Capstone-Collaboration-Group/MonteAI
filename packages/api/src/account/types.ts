import type {
  CreateManagedAccountDto,
  ManagedAccountResponseDto,
} from "@monteai/types";

export interface AccountService {
  /**
   * Staff-provisioned account creation (Admin / ProgramHead only).
   * Creates the Firebase sign-in account and its role profile atomically from
   * the caller's perspective: if the profile cannot be stored, the Firebase
   * user is rolled back by the server.
   */
  createAccount(dto: CreateManagedAccountDto): Promise<ManagedAccountResponseDto>;
}
