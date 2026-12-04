import { useState } from "react";
import {
  BadgeCheck,
  BriefcaseBusiness,
  Building2,
  GraduationCap,
  Lock,
  Mail,
  UserRound,
} from "lucide-react";
import {
  PRIVACY_NOTICE_VERSION,
  TERMS_AND_CONDITIONS_VERSION,
  type ManagedAccountRole,
} from "@monteai/types";
import {
  getApiErrorMessage,
  isValidEmail,
  isValidEmailForRole,
} from "@monteai/utils";
import { Button } from "../Button";
import { Input } from "../Input";
import { Select } from "../common/Select";
import { Drawer } from "../common/Drawer";
import {
  DrawerFooter,
  DrawerHeader,
} from "../common/DrawerHeader";
import { PrivacyNotice } from "../auth/PrivacyNotice";
import { TermsAndConditions } from "../auth/TermsAndConditions";
import { INSTITUTE_OPTIONS } from "../auth/registrationOptions";

export interface AccountFormValues {
  role: ManagedAccountRole;
  firstName: string;
  middleInitial: string;
  lastName: string;
  suffix: string;
  email: string;
  password: string;
  confirmPassword: string;
  institute: string;
  privacyNoticeAccepted: boolean;
  termsAccepted: boolean;
}

export interface AccountDrawerProps {
  open: boolean;
  /** "faculty" adds Faculty accounts; "panelist" adds defense-panel accounts. */
  mode: "faculty" | "panelist";
  /** Roles the current staff member may create in this context. */
  roles: ManagedAccountRole[];
  submitting?: boolean;
  onSubmit: (values: AccountFormValues) => void | Promise<void>;
  onClose: () => void;
}

const ROLE_META: Record<
  ManagedAccountRole,
  { title: string; description: string; icon: React.ElementType }
> = {
  Faculty: {
    title: "Faculty",
    description:
      "Institutional faculty account. Can be assigned as a panelist and use faculty tools.",
    icon: GraduationCap,
  },
  Panelist: {
    title: "Panelist",
    description:
      "Internal panelist account for school-affiliated reviewers. Can sit on defense panels.",
    icon: BriefcaseBusiness,
  },
  Guest: {
    title: "Guest panelist",
    description:
      "External reviewer from outside the school. Limited to reviewing submitted theses.",
    icon: BadgeCheck,
  },
};

function emptyValues(role: ManagedAccountRole): AccountFormValues {
  return {
    role,
    firstName: "",
    middleInitial: "",
    lastName: "",
    suffix: "",
    email: "",
    password: "",
    confirmPassword: "",
    institute: "",
    privacyNoticeAccepted: false,
    termsAccepted: false,
  };
}

function isInstitutional(role: ManagedAccountRole): boolean {
  return role !== "Guest";
}

export function AccountDrawer({
  open,
  mode,
  roles,
  submitting = false,
  onSubmit,
  onClose,
}: AccountDrawerProps) {
  const [values, setValues] = useState<AccountFormValues>(() =>
    emptyValues(roles[0] ?? (mode === "faculty" ? "Faculty" : "Panelist")),
  );
  const [error, setError] = useState("");
  const [consentAt, setConsentAt] = useState(() => new Date().toLocaleString());

  const roleMeta = ROLE_META[values.role];
  const institutional = isInstitutional(values.role);
  const consentRecorded = values.privacyNoticeAccepted && values.termsAccepted;

  const setPrivacyAccepted = (accepted: boolean) => {
    set("privacyNoticeAccepted", accepted);
    if (accepted && values.termsAccepted) setConsentAt(new Date().toLocaleString());
  };

  const setTermsAccepted = (accepted: boolean) => {
    set("termsAccepted", accepted);
    if (accepted && values.privacyNoticeAccepted) setConsentAt(new Date().toLocaleString());
  };

  const set = <K extends keyof AccountFormValues>(
    key: K,
    value: AccountFormValues[K],
  ) => setValues((prev) => ({ ...prev, [key]: value }));

  const selectRole = (role: ManagedAccountRole) => {
    setValues((prev) => ({ ...prev, role }));
    setError("");
  };

  const resetAndClose = () => {
    setValues(emptyValues(values.role));
    setError("");
    setConsentAt(new Date().toLocaleString());
    onClose();
  };

  const submit = async () => {
    if (!values.firstName.trim()) return setError("First name is required.");
    if (!values.lastName.trim()) return setError("Last name is required.");
    if (values.middleInitial && !/^[A-Za-z]$/.test(values.middleInitial)) {
      return setError("Middle initial must be a single letter.");
    }
    if (!values.email.trim()) return setError("Email address is required.");
    if (institutional) {
      if (!isValidEmailForRole(values.email, "Faculty")) {
        return setError("Faculty and panelist accounts must use a @pnm.edu.ph email address.");
      }
      if (!values.institute) {
        return setError("Select the account's institute (ICS, IBE, or ITE).");
      }
    } else if (!isValidEmail(values.email)) {
      return setError("Enter a valid email address for the guest panelist.");
    }
    if (values.password.length < 8) {
      return setError("Password must be at least 8 characters.");
    }
    if (values.password !== values.confirmPassword) {
      return setError("Passwords do not match.");
    }
    if (!values.privacyNoticeAccepted) {
      return setError("Please accept the privacy notice before creating the account.");
    }
    if (!values.termsAccepted) {
      return setError("Please accept the terms and conditions before creating the account.");
    }

    setError("");
    try {
      await onSubmit(values);
      setValues(emptyValues(values.role));
      setConsentAt(new Date().toLocaleString());
    } catch (err) {
      setError(
        getApiErrorMessage(
          err,
          err instanceof Error && err.message
            ? err.message
            : "Could not create the account. Please try again.",
        ),
      );
    }
  };

  return (
    <Drawer isOpen={open} onClose={resetAndClose} position="right" size="lg">
      <DrawerHeader onClose={resetAndClose}>
        <div>
          <p className="text-lg font-semibold text-on-surface">
            {mode === "faculty" ? "Create an account" : "Add a panelist"}
          </p>
          <p className="mt-0.5 text-xs font-normal text-on-surface-variant">
            {mode === "faculty"
              ? "Create a Faculty account or an internal panelist account. Both use a school-issued email."
              : "Add an internal panelist or a guest reviewer from outside the school."}
          </p>
        </div>
      </DrawerHeader>

      <div className="flex-1 space-y-5 overflow-y-auto p-6">
        {roles.length > 1 && (
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: `repeat(${roles.length}, minmax(0, 1fr))` }}
            role="radiogroup"
            aria-label="Account type"
          >
            {roles.map((role) => {
              const meta = ROLE_META[role];
              const Icon = meta.icon;
              const selected = values.role === role;
              return (
                <button
                  key={role}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => selectRole(role)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    selected
                      ? "border-primary bg-primary/10"
                      : "border-outline/30 bg-surface hover:border-primary/40"
                  }`}
                >
                  <span
                    className={`flex items-center gap-1.5 text-sm font-semibold ${
                      selected ? "text-primary" : "text-on-surface"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {meta.title}
                  </span>
                  <span className="mt-1 block text-[11px] leading-snug text-on-surface-variant">
                    {meta.description}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {values.role === "Guest" && (
          <div className="rounded-xl border border-status-approved/30 bg-status-approved/10 px-4 py-3 text-sm text-on-surface">
            <p className="font-semibold">Guest reviewer access</p>
            <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
              Guest panelists can sign in and review thesis submissions, but
              cannot submit theses, manage research groups, or create
              schedules.
            </p>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-on-surface" htmlFor="acct-first">
              First name
            </label>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
              <Input
                id="acct-first"
                className="pl-9"
                value={values.firstName}
                onChange={(e) => set("firstName", e.target.value)}
                maxLength={50}
                placeholder="Juan"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-on-surface" htmlFor="acct-last">
              Last name
            </label>
            <Input
              id="acct-last"
              value={values.lastName}
              onChange={(e) => set("lastName", e.target.value)}
              maxLength={50}
              placeholder="Dela Cruz"
              autoComplete="off"
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-on-surface" htmlFor="acct-mi">
              Middle initial <span className="font-normal text-on-surface-variant">(optional)</span>
            </label>
            <Input
              id="acct-mi"
              value={values.middleInitial}
              onChange={(e) => set("middleInitial", e.target.value.toUpperCase())}
              maxLength={1}
              placeholder="D"
              autoComplete="off"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-on-surface" htmlFor="acct-suffix">
              Suffix <span className="font-normal text-on-surface-variant">(optional)</span>
            </label>
            <Input
              id="acct-suffix"
              value={values.suffix}
              onChange={(e) => set("suffix", e.target.value)}
              maxLength={10}
              placeholder="Jr."
              autoComplete="off"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-on-surface" htmlFor="acct-email">
            Email address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
            <Input
              id="acct-email"
              className="pl-9"
              type="email"
              value={values.email}
              onChange={(e) => set("email", e.target.value)}
              maxLength={100}
              placeholder={institutional ? "juan@pnm.edu.ph" : "reviewer@university.edu"}
              autoComplete="off"
            />
          </div>
          <p className="text-xs text-on-surface-variant">
            {institutional
              ? "Only @pnm.edu.ph addresses are allowed for Faculty and internal panelist accounts."
              : "Guest panelists may use an external email address."}
          </p>
        </div>

        {institutional && (
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-on-surface" htmlFor="acct-institute">
              Institute
            </label>
            <Select
              value={values.institute}
              onChange={(value) => set("institute", value)}
              placeholder="Select an institute"
              options={INSTITUTE_OPTIONS}
              displayValue
              wrapOptions
              className="w-full"
            />
            <p className="text-xs text-on-surface-variant">
              Only ICS, IBE, and ITE are available.
            </p>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-on-surface" htmlFor="acct-password">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
              <Input
                id="acct-password"
                className="pl-9"
                type="password"
                value={values.password}
                onChange={(e) => set("password", e.target.value)}
                minLength={8}
                placeholder="At least 8 characters"
                autoComplete="new-password"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-on-surface" htmlFor="acct-confirm">
              Confirm password
            </label>
            <Input
              id="acct-confirm"
              type="password"
              value={values.confirmPassword}
              onChange={(e) => set("confirmPassword", e.target.value)}
              minLength={8}
              placeholder="Re-enter password"
              autoComplete="new-password"
            />
          </div>
        </div>

        <div className="rounded-xl border border-outline-variant bg-surface-container-low p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
            Consent
          </p>
          <div className="mt-3 space-y-2">
            <PrivacyNotice
              accepted={values.privacyNoticeAccepted}
              onAcceptedChange={setPrivacyAccepted}
            />
            <TermsAndConditions
              accepted={values.termsAccepted}
              onAcceptedChange={setTermsAccepted}
              role={values.role === "Guest" ? "Guest" : values.role}
            />
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-on-surface-variant">
            <Building2 className="h-3.5 w-3.5 shrink-0" />
            {consentRecorded
              ? `Consent accepted at ${consentAt}. The server records the authoritative timestamp when the account is created.`
              : "Privacy notice and terms acceptance are timestamped by the server when the account is created."}
          </p>
          <p className="sr-only">
            Privacy notice version {PRIVACY_NOTICE_VERSION}; terms version{" "}
            {TERMS_AND_CONDITIONS_VERSION}.
          </p>
        </div>

        {error && (
          <p className="text-sm text-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <DrawerFooter>
        <Button variant="ghost" onClick={resetAndClose} disabled={submitting}>
          Cancel
        </Button>
        <Button onClick={() => void submit()} disabled={submitting}>
          {submitting ? "Creating…" : `Create ${roleMeta.title.toLowerCase()} account`}
        </Button>
      </DrawerFooter>
    </Drawer>
  );
}
