import { useCallback, useEffect, useRef, useState } from "react";
import {
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
} from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { TextInput } from "./TextInput";
import { PasswordInput } from "./PasswordInput";
import { hasPendingRegistrationFor } from "./pendingRegistration";
import { useMfaPendingChallenge } from "@monteai/hooks";

type MfaChallengeResponse = {
  mfaRequired: boolean;
  pendingToken?: string | null;
};

type LoginFormProps = {
  auth: Auth;
  onSuccess?: () => void;
  /** Called when the verified user still has a registration awaiting completion. */
  onResumeRegistration?: () => void;
  /**
   * Optional MFA hook. When provided and the server reports TOTP is
   * enrolled for the just-signed-in user, the form publishes a pending
   * challenge (via MfaFlowProvider) and hides itself so the app's
   * MfaLoginFlowGate can render the code-entry screen. Omit to skip MFA.
   */
  mfa?: {
    /** POST /auth/mfa/challenge — authenticated with the fresh Firebase token. */
    challenge: (idToken: string) => Promise<MfaChallengeResponse>;
    /** Revokes the Firebase session when the user cancels the code step. */
    onCancel?: () => void;
  };
  /**
   * Optional pre-sign-in gate. Return an inline error message to block the
   * attempt, or null to allow it. Runs before Firebase authentication and the
   * MFA challenge, so rejected addresses never create a session (the desktop
   * console uses this to stay staff-only).
   */
  validateEmail?: (email: string) => string | null;
};

const RESEND_COOLDOWN_SECONDS = 60;
const POLL_INTERVAL_MS = 4000;

function describeResetError(error: unknown): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "auth/user-not-found":
        return "No account found with that email address.";
      case "auth/invalid-email":
      case "auth/missing-email":
        return "That email address is not valid.";
      case "auth/too-many-requests":
      case "auth/quota-exceeded":
        return "Too many attempts. Please wait a moment and try again.";
      case "auth/network-request-failed":
        return "Network error. Check your connection and try again.";
      default:
        return error.message;
    }
  }
  return error instanceof Error && error.message
    ? error.message
    : "Could not send the reset email. Please try again.";
}

export function LoginForm({
  auth,
  onSuccess,
  onResumeRegistration,
  mfa,
  validateEmail,
}: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [resetView, setResetView] = useState(false);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);
  const [resetCooldown, setResetCooldown] = useState(0);
  const [checking, setChecking] = useState(false);
  const advancingRef = useRef(false);
  const { pending, setPending } = useMfaPendingChallenge();

  const advance = useCallback(() => {
    if (advancingRef.current) return;
    advancingRef.current = true;
    const current = auth.currentUser;
    if (
      current &&
      hasPendingRegistrationFor(current.uid) &&
      onResumeRegistration
    ) {
      onResumeRegistration();
      return;
    }
    onSuccess?.();
  }, [auth, onSuccess, onResumeRegistration]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    // Gate before Firebase/MFA so a rejected address never gets a session.
    const gateError = validateEmail?.(email);
    if (gateError) {
      setError(gateError);
      return;
    }

    setIsSubmitting(true);

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        email,
        password,
      );
      if (credential.user.emailVerified) {
        if (mfa) {
          const idToken = await credential.user.getIdToken();
          let challenge: MfaChallengeResponse;
          try {
            challenge = await mfa.challenge(idToken);
          } catch (err) {
            await signOut(auth);
            throw err;
          }
          if (challenge.mfaRequired && !challenge.pendingToken) {
            await signOut(auth);
            throw new Error("Could not start the two-factor sign-in. Please try again.");
          }
          if (challenge.mfaRequired && challenge.pendingToken) {
            setPending({
              idToken,
              pendingToken: challenge.pendingToken,
              onCancel: mfa.onCancel ?? (() => void signOut(auth)),
            });
            return;
          }
        }
        advance();
      } else {
        setUnverifiedEmail(credential.user.email ?? email);
        setResendIn(RESEND_COOLDOWN_SECONDS);
      }
    } catch (err) {
      if (err instanceof FirebaseError) {
        setError("Invalid email or password.");
      } else {
        setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const recheckVerification = async () => {
    if (checking) return;
    setError(null);
    setNotice(null);
    setChecking(true);
    try {
      const current = auth.currentUser;
      if (!current) {
        throw new Error("Your session ended. Please log in again.");
      }
      await current.reload();
      if (auth.currentUser?.emailVerified) {
        advance();
      } else {
        setError("Email not verified yet. Open the link we sent you, then try again.");
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setChecking(false);
    }
  };

  const resendVerification = async () => {
    if (checking || resendIn > 0) return;
    setError(null);
    setNotice(null);
    setChecking(true);
    try {
      const current = auth.currentUser;
      if (!current) {
        throw new Error("Your session ended. Please log in again.");
      }
      await sendEmailVerification(current);
      setNotice(
        `A new verification link was sent to ${unverifiedEmail ?? current.email}.`,
      );
      setResendIn(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not resend the verification email. Please try again.",
      );
    } finally {
      setChecking(false);
    }
  };

  const backToForm = async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    advancingRef.current = false;
    setUnverifiedEmail(null);
    setNotice(null);
    setError(null);
    setResendIn(0);
    setEmail("");
    setPassword("");
  };

  const openForgotPassword = () => {
    setError(null);
    setNotice(null);
    setResetView(true);
  };

  const backToLogin = () => {
    setResetView(false);
    setResetSentTo(null);
    setResetCooldown(0);
    setError(null);
    setNotice(null);
  };

  const sendResetEmail = async (address: string) => {
    const target = address.trim();
    if (!target) {
      setError("Enter your email address first.");
      return;
    }
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, target);
      setEmail(target);
      setResetSentTo(target);
      setResetCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(describeResetError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendResetEmail(email);
  };

  const resendResetEmail = async () => {
    if (isSubmitting || resetCooldown > 0) return;
    await sendResetEmail(resetSentTo ?? email);
  };

  // Poll while waiting for the email link to be clicked.
  useEffect(() => {
    if (!unverifiedEmail) return;
    const id = window.setInterval(() => {
      (async () => {
        const current = auth.currentUser;
        if (!current) return;
        try {
          await current.reload();
          if (auth.currentUser?.emailVerified) {
            advance();
          }
        } catch {
          // Transient network error — the next tick retries.
        }
      })();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [unverifiedEmail, auth, advance]);

  // Resend cooldown ticker.
  useEffect(() => {
    if (!unverifiedEmail || resendIn <= 0) return;
    const id = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [unverifiedEmail, resendIn]);

  // Reset-email resend cooldown ticker.
  useEffect(() => {
    if (!resetView || resetCooldown <= 0) return;
    const id = window.setTimeout(() => setResetCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resetView, resetCooldown]);

  // While an MFA challenge is pending, the MfaLoginFlowGate renders the
  // code-entry screen instead of this form. Returning null here keeps the
  // form's own state (email/password) intact for a retry or cancel.
  if (pending) {
    return null;
  }

  if (unverifiedEmail) {
    return (
      <section className="flex w-full flex-1 max-w-md flex-col lg:max-w-none">
        <h2 className="text-4xl font-bold text-on-surface">Verify your email</h2>
        <p className="mt-2 text-base text-gray-500">
          We sent a verification link to{" "}
          <span className="font-semibold text-on-surface">{unverifiedEmail}</span>
          . Open it in your inbox to activate your account — this page continues
          automatically once verified.
        </p>
        {notice ? (
          <p className="mt-4 text-sm text-green-600">{notice}</p>
        ) : null}
        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
        <div className="mt-6 flex w-full flex-col gap-3">
          <button
            type="button"
            onClick={recheckVerification}
            disabled={checking || isSubmitting}
            className="h-12 rounded-xl bg-primary font-semibold text-white transition-all hover:bg-primary/90 disabled:opacity-60"
          >
            {checking ? "Checking..." : "I've verified my email"}
          </button>
          <button
            type="button"
            onClick={resendVerification}
            disabled={checking || resendIn > 0}
            className="h-12 rounded-xl border border-outline-variant bg-white font-semibold text-on-surface transition-all hover:border-primary disabled:opacity-60"
          >
            {resendIn > 0 ? `Resend email (${resendIn}s)` : "Resend email"}
          </button>
          <button
            type="button"
            onClick={backToForm}
            disabled={checking || isSubmitting}
            className="h-12 rounded-xl text-sm font-semibold text-primary transition-all hover:opacity-80 disabled:opacity-60"
          >
            Use a different account
          </button>
        </div>
      </section>
    );
  }

  if (resetView) {
    return (
      <section className="flex w-full flex-1 max-w-md flex-col lg:max-w-none">
        <h2 className="text-4xl font-bold text-on-surface">Reset your password</h2>
        {resetSentTo ? (
          <>
            <p className="mt-2 text-base text-gray-500">
              We sent a password reset link to{" "}
              <span className="font-semibold text-on-surface">{resetSentTo}</span>
              . Open it in your inbox to choose a new password.
            </p>
            {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
            <div className="mt-6 flex w-full flex-col gap-3">
              <button
                type="button"
                onClick={resendResetEmail}
                disabled={isSubmitting || resetCooldown > 0}
                className="h-12 rounded-xl border border-outline-variant bg-white font-semibold text-on-surface transition-all hover:border-primary disabled:opacity-60"
              >
                {resetCooldown > 0
                  ? `Resend email (${resetCooldown}s)`
                  : "Resend email"}
              </button>
              <button
                type="button"
                onClick={backToLogin}
                disabled={isSubmitting}
                className="h-12 rounded-xl text-sm font-semibold text-primary transition-all hover:opacity-80 disabled:opacity-60"
              >
                Back to login
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-base text-gray-500">
              Enter the email you registered with and we'll send you a link to
              set a new password.
            </p>
            {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
            <form
              onSubmit={handleSendReset}
              className="mt-6 flex w-full flex-col gap-6"
            >
              <TextInput
                label="Email"
                name="reset-email"
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button
                type="submit"
                disabled={isSubmitting}
                className="h-12 rounded-xl bg-primary font-semibold text-white transition-all hover:bg-primary/90 disabled:opacity-60"
              >
                {isSubmitting ? "Sending..." : "Send reset link"}
              </button>
              <button
                type="button"
                onClick={backToLogin}
                disabled={isSubmitting}
                className="h-12 rounded-xl text-sm font-semibold text-primary transition-all hover:opacity-80 disabled:opacity-60"
              >
                Back to login
              </button>
            </form>
          </>
        )}
      </section>
    );
  }

  return (
    <section className="flex w-full flex-1 max-w-md flex-col lg:max-w-none">
      <h2 className="text-4xl font-bold text-on-surface">Welcome Back</h2>
      <p className="mt-2 text-base text-gray-500">
        Sign in to continue to MonteSkolar.
      </p>

      <form
        onSubmit={handleLogin}
        className="mt-6 flex w-full flex-col gap-6 sm:mt-10"
      >
        <TextInput
          label="Email"
          name="email"
          type="email"
          placeholder="Enter your email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <div className="flex flex-col gap-2">
          <PasswordInput
            label="Password"
            name="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openForgotPassword}
              disabled={isSubmitting}
              className="text-sm font-semibold text-primary transition-all hover:opacity-80 disabled:opacity-60"
            >
              Forgot Password?
            </button>
          </div>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={isSubmitting}
          className="h-12 rounded-xl bg-primary font-semibold text-white transition-all hover:bg-primary/90 disabled:opacity-60"
        >
          {isSubmitting ? "Signing in..." : "Login"}
        </button>
      </form>
    </section>
  );
}
