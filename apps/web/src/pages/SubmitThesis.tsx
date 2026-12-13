import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Check, FileText, FileUp, Lock } from "lucide-react";
import {
  Button,
  ErrorState,
  Spinner,
  StatusBadge,
  ThesisReviewTimeline,
  toThesisLifecycleStatus,
} from "@monteai/ui";
import { useMyThesis, useUserProfile } from "@monteai/hooks";
import type { AuthUser } from "@monteai/types";
import { formatPhtDate } from "@monteai/utils";
import { profileService } from "../lib/authService";
import { thesisService } from "../lib/thesisService";
import { ThesisSubmissionModal } from "../components/ThesisSubmissionModal";

function formatDate(iso?: string): string {
  if (!iso) return "";
  return formatPhtDate(iso);
}

export default function SubmitThesis() {
  const navigate = useNavigate();
  const { profile: rawProfile, isLoading: profileLoading, error: profileError } =
    useUserProfile(profileService);
  // react-query types the hook profile as NoInfer<AuthUser>, which blocks the
  // ternary's discriminant narrowing — re-bind to the plain union first.
  const profile: AuthUser | null = rawProfile;

  const studentProfile = profile?.role === "Student" ? profile : null;
  const isStudent = studentProfile !== null;
  // Faculty submit their own manuscript — no research group, no leadership,
  // no year-level gate (the server applies those only to students).
  const isFaculty = profile?.role === "Faculty";
  const canSubmit = isStudent || isFaculty;
  const position = studentProfile?.position;
  const isLeader = !!position && position.trim().toLowerCase() === "leader";
  const groupName = studentProfile?.researchGroup?.groupName;

  const {
    thesis: myThesis,
    isLoading: thesisLoading,
    error: thesisError,
    refetch: refetchThesis,
  } = useMyThesis(thesisService, canSubmit);

  const [modalMode, setModalMode] = useState<"initial" | "revision" | null>(null);

  if (profileLoading || (canSubmit && thesisLoading)) {
    return (
      <div role="status" className="flex min-h-[55vh] flex-col items-center justify-center gap-3 bg-surface-container-low/60">
        <Spinner size="xl" />
        <p className="text-sm text-on-surface-variant">
          Loading your submission...
        </p>
      </div>
    );
  }

  if (profileError || !profile) {
    return (
      <div className="grid min-h-[55vh] place-items-center bg-surface-container-low/60 p-4">
        <ErrorState title="Profile unavailable" message="We couldn't load your profile. Please try again later." />
      </div>
    );
  }

  // Profiles that can't submit never call /thesis/my, so they see the empty state.
  const thesis = canSubmit ? myThesis : null;
  const lifecycle = toThesisLifecycleStatus(thesis?.status);
  const canRevise = thesis && (isLeader || isFaculty);

  return (
    <div className="min-h-full bg-surface-container-low/70 px-4 py-5 sm:px-6 sm:py-8 xl:px-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 sm:gap-6">
        <header className="relative isolate overflow-hidden rounded-3xl bg-primary p-6 text-on-primary sm:p-8 motion-safe:animate-[thesis-submission-enter_320ms_ease-out_both]">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 -z-10 size-80 rounded-full bg-on-primary/10 blur-3xl" />
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="min-w-0">
              <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-on-primary/85">
                <FileText className="h-4 w-4" aria-hidden="true" /> Thesis submission
              </p>
              <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">My submission</h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-on-primary/85 sm:text-base">
                {isStudent ? "Submit your research group's manuscript and track its progress from review to publication."
                  : "Submit your manuscript and track its progress from review to publication."}
              </p>
            </div>
            {canRevise && (
              <button type="button" onClick={() => setModalMode("revision")} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-on-primary px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-on-primary/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-on-primary">
                <FileUp className="h-4 w-4" aria-hidden="true" /> Submit revision
              </button>
            )}
          </div>
        </header>

        {thesisError ? (
          <ErrorState title="Submission unavailable" message="We couldn't load your submission." onRetry={() => void refetchThesis()} />
        ) : !thesis ? (
          <section className="grid gap-6 rounded-3xl bg-surface p-5 shadow-sm sm:p-7 xl:grid-cols-[minmax(0,1fr)_18rem] motion-safe:animate-[thesis-submission-enter_380ms_ease-out_both]">
            <div className="min-w-0 self-center">
              <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <FileUp className="h-6 w-6" aria-hidden="true" />
              </span>
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">No manuscript submitted yet</h2>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-on-surface-variant">
                {isStudent ? "Your group has not submitted a thesis. Start by adding the title and PDF manuscript — the abstract can be added later."
                  : "Start by adding your thesis title and PDF manuscript — the abstract can be added later."}
              </p>
              {canSubmit && (
                <Button type="button" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl" onClick={() => setModalMode("initial")}>
                  Submit thesis <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </div>
            <aside className="rounded-2xl bg-surface-container-low p-4 sm:p-5">
              <h3 className="text-sm font-semibold">Before you submit</h3>
              <ul className="mt-3 space-y-3 text-sm text-on-surface-variant">
                {[
                  "Prepare a single PDF, up to 25 MB.",
                  "Have your title ready, and enter N/A if the abstract isn't final yet.",
                  isStudent ? "Confirm your research group details." : "Check your author and institute details.",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> {item}
                  </li>
                ))}
              </ul>
            </aside>
          </section>
        ) : (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
            <article className="min-w-0 space-y-5 rounded-3xl bg-surface p-5 shadow-sm sm:p-7 motion-safe:animate-[thesis-submission-enter_360ms_ease-out_both]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-widest text-primary">Submitted manuscript</p>
                <StatusBadge status={lifecycle} className="shrink-0" />
              </div>
              <h2 className="text-xl font-semibold tracking-tight text-on-surface wrap-break-word sm:text-2xl">{thesis.title || "Untitled"}</h2>

              <dl className="grid gap-x-5 gap-y-3 rounded-2xl bg-surface-container-low p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-on-surface-variant">{isStudent ? "Research group" : "Submission type"}</dt>
                  <dd className="mt-1 font-medium text-on-surface wrap-break-word">{isStudent ? groupName || "—" : "Individual"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-on-surface-variant">Institute</dt>
                  <dd className="mt-1 font-medium text-on-surface wrap-break-word">{thesis.institute || (isFaculty ? profile.institute : undefined) || "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-on-surface-variant">Authors</dt>
                  <dd className="mt-1 font-medium text-on-surface wrap-break-word">{thesis.authors?.length ? thesis.authors.join(", ") : "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-on-surface-variant">Submitted</dt>
                  <dd className="mt-1 font-medium text-on-surface">{formatDate(thesis.submittedAt) || "—"}</dd>
                </div>
                {thesis.authorsWithheld && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-on-surface-variant">AI search &amp; assistant</dt>
                    <dd className="mt-1 font-medium text-on-surface">
                      Author names withheld — MonteAI refers to this work by its title only. Your names remain in the catalog and on the PDF.
                    </dd>
                  </div>
                )}
              </dl>

              <div>
                <h3 className="text-sm font-semibold text-on-surface">Abstract</h3>
                <p className="mt-2 line-clamp-4 text-sm leading-relaxed text-on-surface-variant wrap-break-word">
                  {thesis.abstract || "No abstract provided."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl"
                  onClick={() => navigate(`/thesis/view/${thesis.id}`)}
                >
                  Open thesis <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                {!isLeader && !isFaculty && (
                  <p className="flex items-center gap-1.5 text-xs text-on-surface-variant">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    Only the group leader can edit this submission.
                  </p>
                )}
              </div>
            </article>

            <aside className="rounded-3xl bg-surface p-5 shadow-sm sm:p-6 motion-safe:animate-[thesis-submission-enter_420ms_ease-out_both]">
              <h2 className="text-base font-semibold text-on-surface">Review timeline</h2>
              <p className="mt-1 text-xs text-on-surface-variant">Milestones update as your manuscript progresses.</p>
              <ThesisReviewTimeline thesis={thesis} className="mt-5" />
            </aside>
          </div>
        )}
      </div>

      <ThesisSubmissionModal
        open={modalMode !== null}
        mode={modalMode === "revision" ? "revision" : "initial"}
        thesisId={thesis?.id}
        onClose={() => setModalMode(null)}
      />
    </div>
  );
}
