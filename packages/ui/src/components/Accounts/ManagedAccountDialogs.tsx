import { useId, useState, type FormEvent } from "react";
import type { FacultyService } from "@monteai/api";
import { useDeleteFaculty, useUpdateFaculty } from "@monteai/hooks";
import type { ManagedAccountRole, UpdateFacultyDto } from "@monteai/types";
import { fullNameHelper, getApiErrorMessage } from "@monteai/utils";
import { Button } from "../Button";
import { Input } from "../Input";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { Modal } from "../common/Modal";
import { INSTITUTE_OPTIONS, normalizeInstitute } from "../auth/registrationOptions";
import { toast } from "../toast";

interface ManagedAccountProfile {
  id: string;
  role: ManagedAccountRole;
  email: string;
  firstName: string;
  middleInitial?: string | null;
  lastName: string;
  suffix?: string | null;
  institute?: string | null;
}

export interface ManagedAccountAction {
  type: "edit" | "remove";
  account: ManagedAccountProfile;
}

const roleLabels: Record<ManagedAccountRole, string> = {
  Faculty: "Faculty",
  Panelist: "Internal panelist",
  Guest: "Guest panelist",
};

function errorMessage(error: unknown, fallback: string) {
  return getApiErrorMessage(
    error,
    error instanceof Error && !("isAxiosError" in error) ? error.message : fallback,
  );
}

interface ManagedAccountDialogsProps {
  action: ManagedAccountAction;
  facultyService: FacultyService;
  onClose: () => void;
}

export function ManagedAccountDialogs({ action, facultyService, onClose }: ManagedAccountDialogsProps) {
  const update = useUpdateFaculty(facultyService);
  const remove = useDeleteFaculty(facultyService);
  const [error, setError] = useState("");
  const titleId = useId();
  const { account } = action;
  const label = roleLabels[account.role];

  if (action.type === "remove") {
    const name = fullNameHelper(account.firstName, account.middleInitial ?? undefined, account.lastName, account.suffix ?? undefined);

    const confirmRemove = async () => {
      if (remove.isPending) return;
      setError("");
      try {
        if (!await remove.mutateAsync(account.id)) {
          setError("This account could not be found. Refresh the directory and try again.");
          return;
        }
        toast.success(`${label} account removed`);
        onClose();
      } catch (err) {
        setError(errorMessage(err, "Could not remove the account. Please try again."));
      }
    };

    return (
      <ConfirmDialog
        open
        title={`Remove ${label.toLowerCase()} account?`}
        description={`This permanently removes ${name} (${account.email}) from MonteSkolar. It does not just remove a panel assignment.`}
        confirmLabel="Remove account"
        loading={remove.isPending}
        onConfirm={() => void confirmRemove()}
        onCancel={() => { if (!remove.isPending) onClose(); }}
      >
        {error && <p className="text-sm text-error" role="alert">{error}</p>}
      </ConfirmDialog>
    );
  }

  const currentInstitute = normalizeInstitute(account.institute ?? "");
  const defaultInstitute = INSTITUTE_OPTIONS.some(({ value }) => value === currentInstitute) ? currentInstitute : "";

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (update.isPending) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "").trim();
    const firstName = value("firstName");
    const lastName = value("lastName");
    if (!firstName || !lastName) {
      setError("First and last names are required.");
      return;
    }

    const dto: UpdateFacultyDto = {
      firstName,
      lastName,
      middleInitial: value("middleInitial"),
      suffix: value("suffix"),
      institute: account.role === "Guest" ? undefined : value("institute") || undefined,
    };

    setError("");
    try {
      if (!await update.mutateAsync({ facultyId: account.id, dto })) {
        setError("This account could not be found. Refresh the directory and try again.");
        return;
      }
      toast.success(`${label} account updated`);
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Could not save the account. Please try again."));
    }
  };

  return (
    <Modal
      isOpen
      ariaLabelledBy={titleId}
      onClose={() => { if (!update.isPending) onClose(); }}
      className="max-h-[calc(100dvh-2rem)]"
    >
      <form onSubmit={(event) => void save(event)} className="flex min-h-0 flex-col">
        <header className="shrink-0 border-b border-outline-variant/60 px-5 py-4 sm:px-6">
          <h2 id={titleId} className="text-lg font-semibold text-on-surface">Edit {label.toLowerCase()} profile</h2>
          <p className="mt-1 break-all text-sm text-on-surface-variant">{account.email}</p>
          <p className="mt-1 text-xs text-on-surface-variant">Sign-in email and account role cannot be changed here.</p>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          <fieldset disabled={update.isPending} className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm font-medium">
              <span>First name</span>
              <Input name="firstName" defaultValue={account.firstName} maxLength={50} required autoFocus />
            </label>
            <label className="space-y-1.5 text-sm font-medium">
              <span>Last name</span>
              <Input name="lastName" defaultValue={account.lastName} maxLength={50} required />
            </label>
            <label className="space-y-1.5 text-sm font-medium">
              <span>Middle initial (optional)</span>
              <Input name="middleInitial" defaultValue={account.middleInitial ?? ""} maxLength={1} pattern="[A-Za-z]" />
            </label>
            <label className="space-y-1.5 text-sm font-medium">
              <span>Suffix (optional)</span>
              <Input name="suffix" defaultValue={account.suffix ?? ""} maxLength={10} />
            </label>
            {account.role !== "Guest" && (
              <label className="space-y-1.5 text-sm font-medium sm:col-span-2">
                <span>Institute</span>
                <select name="institute" defaultValue={defaultInstitute} className="h-10 w-full rounded-lg border border-outline/30 bg-surface px-3 text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20">
                  <option value="" disabled>{defaultInstitute ? "Select an institute" : account.institute || "Select an institute"}</option>
                  {INSTITUTE_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            )}
          </fieldset>
          {error && <p className="mt-4 text-sm text-error" role="alert">{error}</p>}
        </div>

        <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-outline-variant/60 px-5 py-4 sm:px-6">
          <Button type="button" variant="ghost" onClick={onClose} disabled={update.isPending}>Cancel</Button>
          <Button type="submit" disabled={update.isPending}>{update.isPending ? "Saving…" : "Save changes"}</Button>
        </footer>
      </form>
    </Modal>
  );
}
