// packages/ui/src/components/Toaster.tsx
import type { CSSProperties } from "react";
import { Toaster as SonnerToaster, toast } from "sonner";

/**
 * Amber "in progress" toast (e.g. the catalog's approve / reindex / status
 * mutations). A long-running request must look WORKING instead of silent until
 * the green "Done" banner appears — and the banner sits above the table, so on
 * a long catalog it can be scrolled out of view while the row you clicked is
 * not.
 *
 * Inline style, not a class: sonner injects its own CSS with higher specificity
 * than utility classes on its own nodes, and the project mixes Tailwind v4
 * (web) and v3 (desktop), so important-modifier syntax is not portable here.
 */
const LOADING_TOAST_STYLE: CSSProperties = {
  background: "#fffbeb", // amber-50
  color: "#78350f", // amber-900
  border: "1px solid #fcd34d", // amber-300
};

/**
 * Shows a persistent amber toast with sonner's spinner. Resolve it with
 * `toast.dismiss(id)` (banner/inline result takes over) or `toast.success(...)`
 * / `toast.error(...)`.
 *
 * Capped at 30s rather than sonner's infinite loading default: if the caller
 * unmounts mid-request the completion callback never runs, and a toast that
 * spins forever would claim the thesis is still processing. The row-level
 * "Processing" chip stays accurate either way.
 */
export function loadingToast(message: string) {
  return toast.loading(message, { style: LOADING_TOAST_STYLE, duration: 30_000 });
}

export function Toaster() {
  return <SonnerToaster position="top-right" richColors closeButton />;
}
