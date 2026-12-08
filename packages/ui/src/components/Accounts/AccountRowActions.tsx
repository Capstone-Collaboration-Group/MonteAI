import { Pencil, Trash2 } from "lucide-react";
import { Button } from "../Button";

interface AccountRowActionsProps {
  name: string;
  onEdit: () => void;
  onRemove: () => void;
}

export function AccountRowActions({ name, onEdit, onRemove }: AccountRowActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        className="inline-flex min-h-11 items-center gap-1.5 px-2 text-xs"
        aria-label={`Edit ${name}`}
        onClick={(event) => { event.stopPropagation(); onEdit(); }}
      >
        <Pencil aria-hidden="true" className="h-3.5 w-3.5" /> Edit
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="inline-flex min-h-11 items-center gap-1.5 px-2 text-xs text-error hover:text-error"
        aria-label={`Remove ${name}`}
        onClick={(event) => { event.stopPropagation(); onRemove(); }}
      >
        <Trash2 aria-hidden="true" className="h-3.5 w-3.5" /> Remove
      </Button>
    </div>
  );
}
