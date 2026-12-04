import { useState } from "react";
import { toast } from "sonner";
import { useCreateAccount, useDeleteFaculty, usePanelistSchedules } from "@monteai/hooks";
import type { AccountService, FacultyService, PanelistScheduleService } from "@monteai/api";
import type { CreateManagedAccountDto, PanelistResponseDto } from "@monteai/types";
import { getApiErrorMessage } from "@monteai/utils";
import {
  PRIVACY_NOTICE_VERSION,
  TERMS_AND_CONDITIONS_VERSION,
} from "@monteai/types";
import { ConfirmDialog } from "../components/common";
import { PanelistView, PanelistViewSkeleton } from "../components/Panelist";
import {
  AccountDrawer,
  type AccountFormValues,
} from "../components/Accounts";

interface PanelistPageProps {
  panelistScheduleService: PanelistScheduleService;
  /**
   * Staff-provisioned account creation. When supplied together with a
   * ProgramHead/Admin `role`, the page shows its own "Add Panelist" flow,
   * including the guest-panelist option for external reviewers.
   */
  accountService?: AccountService;
  /**
   * Staff-provisioned account deletion backend (Faculty service — guest
   * panelists live behind the faculty delete endpoint). Optional so the page
   * still renders read-only for non-staff contexts.
   */
  facultyService?: FacultyService;
  /** Current signed-in profile role — controls who may create accounts. */
  role?: string;
  onCreateNew?: () => void;
}

function toCreateDto(values: AccountFormValues): CreateManagedAccountDto {
  return {
    firstName: values.firstName.trim(),
    middleInitial: values.middleInitial.trim() || undefined,
    lastName: values.lastName.trim(),
    suffix: values.suffix.trim() || undefined,
    email: values.email.trim().toLowerCase(),
    password: values.password,
    role: values.role,
    institute: values.role === "Guest" ? undefined : values.institute,
    privacyNoticeAccepted: values.privacyNoticeAccepted,
    privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
    termsAccepted: values.termsAccepted,
    termsVersion: TERMS_AND_CONDITIONS_VERSION,
  };
}

export function PanelistPage({
  panelistScheduleService,
  accountService,
  facultyService,
  role,
  onCreateNew,
}: PanelistPageProps) {
  const {
    data: panelists = [],
    isLoading: loadingPanelists,
    error: panelistError,
  } = usePanelistSchedules(panelistScheduleService);

  const createAccount = useCreateAccount(accountService);
  const deleteFaculty = useDeleteFaculty(facultyService);
  const [accountDrawerOpen, setAccountDrawerOpen] = useState(false);
  const [deleting, setDeleting] = useState<PanelistResponseDto | null>(null);
  const canCreate =
    !!accountService && (role === "Admin" || role === "ProgramHead");
  const canDeletePanelists =
    !!facultyService && (role === "Admin" || role === "ProgramHead");

  const handleCreateAccount = async (values: AccountFormValues) => {
    const created = await createAccount.mutateAsync(toCreateDto(values));
    toast.success(
      `${created.role === "Guest" ? "Guest panelist" : "Panelist"} account created for ${created.email}`,
    );
    setAccountDrawerOpen(false);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      const ok = await deleteFaculty.mutateAsync(deleting.id);
      if (ok) toast.success("Guest panelist account deleted");
      else toast.error("Couldn't delete the guest panelist");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't delete the guest panelist"));
    } finally {
      setDeleting(null);
    }
  };

  if (loadingPanelists) {
    return <PanelistViewSkeleton />;
  }

  return (
    <>
      <PanelistView
        panelists={panelists}
        isLoading={loadingPanelists}
        hasError={!!panelistError}
        onCreateNew={canCreate ? () => setAccountDrawerOpen(true) : onCreateNew}
        onDelete={canDeletePanelists ? setDeleting : undefined}
      />

      {canCreate && (
        <AccountDrawer
          open={accountDrawerOpen}
          mode="panelist"
          roles={["Panelist", "Guest"]}
          submitting={createAccount.isPending}
          onSubmit={handleCreateAccount}
          onClose={() => setAccountDrawerOpen(false)}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete guest panelist?"
        description={
          deleting
            ? `This will permanently remove the guest panelist account for "${deleting.firstName} ${deleting.lastName}" (${deleting.email}). This action cannot be undone.`
            : undefined
        }
        confirmLabel="Remove panelist"
        variant="danger"
        loading={deleteFaculty.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
