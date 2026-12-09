import { useState } from "react";
import { toast } from "sonner";
import { useCreateAccount, usePanelistSchedules } from "@monteai/hooks";
import type { AccountService, FacultyService, PanelistScheduleService } from "@monteai/api";
import type { CreateManagedAccountDto } from "@monteai/types";
import {
  PRIVACY_NOTICE_VERSION,
  TERMS_AND_CONDITIONS_VERSION,
} from "@monteai/types";
import { PanelistView, PanelistViewSkeleton } from "../components/Panelist";
import {
  AccountDrawer,
  type AccountFormValues,
} from "../components/Accounts";
import { ManagedAccountDialogs, type ManagedAccountAction } from "../components/Accounts/ManagedAccountDialogs";

interface PanelistPageProps {
  panelistScheduleService: PanelistScheduleService;
  /**
   * Staff-provisioned account creation. When supplied together with a
   * ProgramHead/Admin `role`, the page shows its own "Add Panelist" flow,
   * including the guest-panelist option for external reviewers.
   */
  accountService?: AccountService;
  /**
   * Faculty-backed profiles share the same edit and removal endpoints.
   * Optional so the page can render read-only in other contexts.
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
  const [accountDrawerOpen, setAccountDrawerOpen] = useState(false);
  const [accountAction, setAccountAction] = useState<ManagedAccountAction | null>(null);
  const isStaff = role === "Admin" || role === "ProgramHead";
  const canCreate = !!accountService && isStaff;
  const canManage = !!facultyService && isStaff;

  const handleCreateAccount = async (values: AccountFormValues) => {
    const created = await createAccount.mutateAsync(toCreateDto(values));
    toast.success(
      `${created.role === "Guest" ? "Guest panelist" : "Panelist"} account created for ${created.email}`,
    );
    setAccountDrawerOpen(false);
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
        onManage={canManage ? setAccountAction : undefined}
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

      {canManage && facultyService && accountAction && (
        <ManagedAccountDialogs
          action={accountAction}
          facultyService={facultyService}
          onClose={() => setAccountAction(null)}
        />
      )}
    </>
  );
}
