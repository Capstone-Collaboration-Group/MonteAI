import { useState } from "react";
import { toast } from "sonner";
import { useCreateAccount, useFaculties, useProgramHeads } from "@monteai/hooks";
import type { AccountService, FacultyService, ProgramHeadService } from "@monteai/api";
import type { CreateManagedAccountDto } from "@monteai/types";
import {
  PRIVACY_NOTICE_VERSION,
  TERMS_AND_CONDITIONS_VERSION,
} from "@monteai/types";
import { FacultyView, FacultyViewSkeleton } from "../components/Faculty";
import {
  AccountDrawer,
  type AccountFormValues,
} from "../components/Accounts";
import { ManagedAccountDialogs, type ManagedAccountAction } from "../components/Accounts/ManagedAccountDialogs";

interface FacultyPageProps {
  facultyService: FacultyService;
  programHeadService: ProgramHeadService;
  /**
   * Staff-provisioned account creation. When supplied together with a
   * ProgramHead/Admin `role`, the page shows its own "Add Member" flow.
   */
  accountService?: AccountService;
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

export function FacultyPage({
  facultyService,
  programHeadService,
  accountService,
  role,
  onCreateNew,
}: FacultyPageProps) {
  const {
    data: faculties = [],
    isLoading: loadingFaculty,
    error: facultyError,
  } = useFaculties(facultyService);

  const {
    data: programHeads = [],
    isLoading: loadingPH,
    error: phError,
  } = useProgramHeads(programHeadService);

  const createAccount = useCreateAccount(accountService);
  const [accountDrawerOpen, setAccountDrawerOpen] = useState(false);
  const [accountAction, setAccountAction] = useState<ManagedAccountAction | null>(null);
  const canManage = role === "Admin" || role === "ProgramHead";
  const canCreate = !!accountService && canManage;

  const handleCreateAccount = async (values: AccountFormValues) => {
    const created = await createAccount.mutateAsync(toCreateDto(values));
    const label =
      created.role === "Guest"
        ? "Guest panelist"
        : created.role === "Panelist"
          ? "Panelist"
          : "Faculty";
    toast.success(`${label} account created for ${created.email}`);
    setAccountDrawerOpen(false);
  };

  if (loadingFaculty || loadingPH) {
    return <FacultyViewSkeleton />;
  }

  return (
    <>
      <FacultyView
        faculties={faculties}
        programHeads={programHeads}
        isLoading={loadingFaculty || loadingPH}
        hasError={!!facultyError || !!phError}
        onCreateNew={canCreate ? () => setAccountDrawerOpen(true) : onCreateNew}
        onManage={canManage ? setAccountAction : undefined}
      />

      {canCreate && (
        <AccountDrawer
          open={accountDrawerOpen}
          mode="faculty"
          roles={["Faculty", "Panelist"]}
          submitting={createAccount.isPending}
          onSubmit={handleCreateAccount}
          onClose={() => setAccountDrawerOpen(false)}
        />
      )}
      {canManage && accountAction && (
        <ManagedAccountDialogs
          action={accountAction}
          facultyService={facultyService}
          onClose={() => setAccountAction(null)}
        />
      )}
    </>
  );
}
