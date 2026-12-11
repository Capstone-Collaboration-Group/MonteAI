export type AnnouncementPriority = "Normal" | "Important" | "Urgent";

export const PRIORITY_OPTIONS: AnnouncementPriority[] = ["Normal", "Important", "Urgent"];

// Every class below is a complete literal so Tailwind can detect it while
// scanning the shared UI sources.
export const PRIORITY_BADGE_CLASS: Record<AnnouncementPriority, string> = {
  Normal: "bg-primary/10 text-primary ring-1 ring-inset ring-primary/20",
  Important: "bg-status-pending/20 text-on-surface ring-1 ring-inset ring-status-pending/50",
  Urgent: "bg-error/10 text-error ring-1 ring-inset ring-error/20",
};

export const PRIORITY_TILE_CLASS: Record<AnnouncementPriority, string> = {
  Normal: "bg-primary/10 text-primary",
  Important: "bg-status-pending/20 text-on-surface",
  Urgent: "bg-error/10 text-error",
};

export const PRIORITY_DOT_CLASS: Record<AnnouncementPriority, string> = {
  Normal: "bg-primary",
  Important: "bg-status-pending",
  Urgent: "bg-error",
};

export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();

  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** Last path segment of an attachment URL, falling back to the raw value. */
export function fileNameFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split("/").filter(Boolean).pop();

    return last ? decodeURIComponent(last) : parsed.hostname;
  } catch {
    return url;
  }
}

export function hostFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
