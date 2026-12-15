import { isAxiosError, type AxiosInstance } from "axios";
import type { UserProfileDto, UpdateProfileRequest } from "@monteai/types";
import { handle404 } from "@monteai/utils";

import type { UserService } from "./types";

/**
 * Maps POST /auth/change-password failures onto the auth/* codes the settings
 * UI already understands (same vocabulary as the mobile app's authService).
 * Anything else keeps the server's message.
 */
function toChangePasswordError(err: unknown): Error {
    if (!isAxiosError(err)) {
        return err instanceof Error ? err : new Error("Password change failed.");
    }

    const status = err.response?.status;
    const data = err.response?.data as
        | { message?: string; Message?: string }
        | undefined;
    const message = data?.message ?? data?.Message ?? "";

    let code: string | undefined;
    if (status === 429) {
        code = "auth/too-many-requests";
    } else if (status === 400 && /at least 6/i.test(message)) {
        code = "auth/weak-password";
    } else if (status === 401 && /password/i.test(message)) {
        code = "auth/wrong-password";
    } else if (status === 401 || status === 404) {
        code = "auth/no-current-user";
    }

    const error = new Error(message || "Password change failed.") as Error & {
        code?: string;
    };
    if (code) error.code = code;
    return error;
}

export class LiveUserService implements UserService {
    private readonly client: AxiosInstance;
    constructor(client: AxiosInstance) {
        this.client = client;
    }

    async getMe(): Promise<UserProfileDto | null> {
        try {
            const { data } = await this.client.get<UserProfileDto>("/User/me");
            return data;
        } catch (err) {
            return handle404(err, null);
        }
    }

    async updateMe(dto: UpdateProfileRequest): Promise<UserProfileDto | null> {
        try {
            // Empty strings are dropped: the server maps onto char columns
            // (e.g. middleInitial) where "" is invalid, and null/absent means
            // "leave unchanged".
            const payload = Object.fromEntries(
                Object.entries(dto).filter(([, value]) => value !== "" && value !== undefined)
            ) as UpdateProfileRequest;
            const { data } = await this.client.put<UserProfileDto>("/User/me", payload);
            return data;
        } catch (err) {
            return handle404(err, null);
        }
    }

    async revokeSessions(): Promise<boolean> {
        try {
            await this.client.post("/User/revoke-sessions");
            return true;
        } catch {
            return false;
        }
    }

    async changePassword(currentPassword: string, newPassword: string): Promise<void> {
        try {
            await this.client.post("/auth/change-password", {
                currentPassword,
                newPassword,
            });
        } catch (err) {
            throw toChangePasswordError(err);
        }
    }
}
