import type { UserProfileDto, UpdateProfileRequest } from "@monteai/types";

export interface UserService {
    /** Profile of the authenticated user (resolved server-side by role). */
    getMe(): Promise<UserProfileDto | null>;
    /** Partially update the authenticated user's profile. Returns the updated profile. */
    updateMe(dto: UpdateProfileRequest): Promise<UserProfileDto | null>;
    /** Revoke all Firebase refresh tokens for the authenticated user (signs out every device). */
    revokeSessions(): Promise<boolean>;
    /**
     * Server-managed password change (POST /auth/change-password). The server
     * verifies the current password, writes the new one through the Firebase
     * Admin SDK, and queues the "password changed" security email.
     *
     * Never call Firebase's client-side updatePassword() instead: it goes
     * straight to Google, so the API never learns about the change and no
     * notification is ever sent.
     *
     * Rejects with an Error carrying a Firebase-style `code`
     * (auth/wrong-password, auth/weak-password, auth/too-many-requests,
     * auth/no-current-user) so callers keep one error vocabulary.
     */
    changePassword(currentPassword: string, newPassword: string): Promise<void>;
}
