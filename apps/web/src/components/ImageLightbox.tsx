import { useEffect, useRef, useState } from "react";
import { Expand, X } from "lucide-react";

type ImageLightboxProps = {
  src: string;
  alt: string;
  aspectRatio?: string;
};

export function ImageLightbox({ src, alt, aspectRatio }: ImageLightboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dialogRef.current?.close();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  const closeDialog = () => dialogRef.current?.close();

  return (
    <>
      <button
        type="button"
        aria-label={`View ${alt} full image`}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
        style={aspectRatio ? { aspectRatio } : undefined}
        className="group relative block aspect-[16/7] min-h-36 w-full cursor-zoom-in overflow-hidden rounded-xl bg-surface-container-low text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <img src={src} alt={alt} className="h-full w-full object-contain" />
        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1.5 rounded-full bg-surface/95 px-2.5 py-1 text-[11px] font-semibold text-primary shadow-sm transition-colors group-hover:bg-primary group-hover:text-on-primary group-focus-visible:bg-primary group-focus-visible:text-on-primary">
          <Expand className="h-3.5 w-3.5" aria-hidden="true" />
          View full image
        </span>
      </button>

      <dialog
        ref={dialogRef}
        aria-label={`${alt} full image`}
        onClose={() => setIsOpen(false)}
        onCancel={(event) => {
          event.preventDefault();
          closeDialog();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDialog();
        }}
        className="m-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-6xl overflow-hidden rounded-2xl border border-outline-variant bg-surface p-0 text-on-surface shadow-2xl backdrop:bg-on-surface/70 dark:backdrop:bg-surface/85"
      >
        <div className="flex max-h-[92dvh] flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-outline-variant/70 px-4 py-3">
            <h2 className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-base">
              {alt}
            </h2>
            <button
              type="button"
              onClick={closeDialog}
              aria-label="Close image preview"
              autoFocus
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex min-h-0 items-center justify-center overflow-auto bg-surface-container-low p-2 sm:p-4">
            <img
              src={src}
              alt={alt}
              className="max-h-[80dvh] max-w-full object-contain"
            />
          </div>
        </div>
      </dialog>
    </>
  );
}
