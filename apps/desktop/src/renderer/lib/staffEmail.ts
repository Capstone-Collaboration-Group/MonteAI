// apps/desktop/src/renderer/lib/staffEmail.ts
//
// The installed console is staff-only. Faculty, administrators and program
// heads use @pnm.edu.ph; students use @student.pnm.edu.ph (or a personal
// address) on the web/mobile apps. Reuse the shared rule so the desktop cannot
// drift from registration: `isValidEmailForRole(email, "Faculty")` requires a
// valid mailbox that ends with the exact @pnm.edu.ph domain, which also rejects
// student subdomains such as juan@student.pnm.edu.ph.
import { FACULTY_EMAIL_DOMAIN, isValidEmailForRole } from "@monteai/utils";

/**
 * Individually approved superuser mailboxes outside @pnm.edu.ph. Exact,
 * full-address matches only (trimmed, case-insensitive) — never a domain
 * wildcard, so no other gmail.com address is affected. Keep this list minimal:
 * every entry ships inside the app bundle and bypasses the domain rule.
 */
const SUPERUSER_EMAILS: ReadonlySet<string> = new Set([
  // Owner / superuser console account.
  "charlesbernard.balaguer.041504@gmail.com",
  "liyowang31@gmail.com"
]);

export const STAFF_EMAIL_MESSAGE =
  "The MonteSkolar desktop console is limited to approved staff accounts: " +
  `${FACULTY_EMAIL_DOMAIN} addresses (faculty, administrators and program heads) ` +
  "and individually authorized superusers. Student accounts must sign in " +
  "through the MonteSkolar web app.";

export const STAFF_EMAIL_SIGN_OUT_MESSAGE =
  `This console is limited to approved staff accounts (${FACULTY_EMAIL_DOMAIN} ` +
  "or superuser) — signing you out…";

/** True for a valid @pnm.edu.ph mailbox or an approved superuser address. */
export function isStaffEmail(email: string | null | undefined): boolean {
  const value = (email ?? "").trim().toLowerCase();
  if (!value) return false;
  return SUPERUSER_EMAILS.has(value) || isValidEmailForRole(value, "Faculty");
}

/** Inline login error for blocked addresses, or null when the email is allowed. */
export function validateStaffEmail(email: string): string | null {
  const value = email.trim();
  if (!value) return "Enter your email address.";
  return isStaffEmail(value) ? null : STAFF_EMAIL_MESSAGE;
}
