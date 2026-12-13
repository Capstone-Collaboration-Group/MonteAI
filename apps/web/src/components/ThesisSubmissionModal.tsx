import { useEffect, useId, useRef, useState } from "react";
import { Check, FileUp, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { MetadataForm, type ThesisMetadata } from "./MetadataForm";
import { UploadThesisDocument } from "./UploadThesisDocument";
import { ConfirmGroupInformation } from "./ConfirmGroupInformation";
import { thesesKeys, useUserProfile } from "@monteai/hooks";
import { Spinner, Textarea, toast } from "@monteai/ui";
import { getApiErrorMessage } from "@monteai/utils";
import { profileService } from "../lib/authService";
import { thesisService } from "../lib/thesisService";
import { isStudent } from "@monteai/types";

type Step = "metadata" | "upload" | "confirm";
type SubmissionMode = "initial" | "revision";

const STEPS: Record<Step, { label: string; title: string; description: string }> = {
  metadata: { label: "Details", title: "Manuscript details", description: "Add the title and abstract reviewers will see. Enter N/A if the abstract isn't ready yet." },
  upload: { label: "PDF", title: "Upload your manuscript", description: "Choose the PDF you want to submit for review." },
  confirm: { label: "Review", title: "Review your submission", description: "Make sure the information and attachment are correct before you send them." },
};

interface ThesisSubmissionModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitted?: () => void;
  mode?: SubmissionMode;
  thesisId?: string;
}

export function ThesisSubmissionModal({
  open,
  mode = "initial",
  ...props
}: ThesisSubmissionModalProps) {
  return open ? <SubmissionWizard key={`${mode}:${props.thesisId ?? ""}`} mode={mode} {...props} /> : null;
}

function SubmissionWizard({
  onClose,
  onSubmitted,
  mode,
  thesisId,
}: Omit<ThesisSubmissionModalProps, "open" | "mode"> & { mode: SubmissionMode }) {
  const isRevision = mode === "revision";
  const queryClient = useQueryClient();
  const { profile, isLoading, error } = useUserProfile(profileService);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const revisionAbstractId = useId();
  const withholdAuthorsId = useId();

  const [step, setStep] = useState<Step>(isRevision ? "upload" : "metadata");
  const [metadata, setMetadata] = useState<ThesisMetadata | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [revisionAbstract, setRevisionAbstract] = useState("");
  const [authorsWithheld, setAuthorsWithheld] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState("");

  const student = profile && isStudent(profile) ? profile : null;
  const group = student?.researchGroup;
  let restriction = "";
  if (error || !profile) restriction = "We couldn't load your profile. Close this dialog and try again.";
  else if (profile.role !== "Student" && profile.role !== "Faculty") restriction = "Only students and faculty can submit a thesis.";
  else if (student && student.yearLevel !== 3 && student.yearLevel !== 4) restriction = "Only 3rd and 4th year students may submit a manuscript.";
  else if (student && !group) restriction = "Join a research group before submitting a manuscript.";
  else if (isRevision && !thesisId) restriction = "There is no manuscript to revise.";

  const program = [...new Set(group?.members.map((member) => member.program).filter(Boolean))].join(", ") || student?.program || "—";
  const institute = group?.institute || (profile?.role === "Faculty" ? profile.institute : student?.institute) || "—";
  const names = group?.members.map((member) => member.name).filter(Boolean) ?? [];
  const members = names.length > 0 ? names : profile ? [`${profile.firstName} ${profile.lastName}`.trim()] : [];
  const steps: Step[] = isRevision ? ["upload", "confirm"] : ["metadata", "upload", "confirm"];
  const activeStep = steps.indexOf(step);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    if (!isLoading && !restriction) {
      if (dialogRef.current) dialogRef.current.scrollTop = 0;
      stepHeadingRef.current?.focus({ preventScroll: true });
    }
  }, [step, isLoading, restriction]);

  const requestClose = () => { if (!isSubmitting) onClose(); };
  const goToStep = (next: Step) => {
    setSubmissionError("");
    setStep(next);
  };

  const handleSubmit = async () => {
    if (!profile || !file || restriction || isSubmitting) return;

    setSubmissionError("");
    setIsSubmitting(true);
    try {
      if (isRevision && thesisId) {
        const success = await thesisService.createThesisVersion(
          thesisId,
          file,
          "Revised Submission",
          revisionAbstract.trim() || undefined
        );

        if (!success) throw new Error("The revised version could not be saved.");
      } else if (!isRevision && metadata) {
        await thesisService.submitThesis({
          title: metadata.title,
          abstract: metadata.abstract,
          filePath: "",
          uploadedById: profile.id,
          // Student consent choice — the server stores it per thesis; the
          // research office can still change it later.
          authorsWithheld,
        }, file);
      } else {
        return;
      }

      await queryClient.invalidateQueries({ queryKey: thesesKeys.all });
      toast.success(isRevision ? "Your revised version was submitted." : "Your manuscript was submitted for review.");
      onSubmitted?.();
      onClose();
    } catch (err) {
      setSubmissionError(getApiErrorMessage(err, "Couldn't submit the manuscript. Please try again."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); requestClose(); }}
      onClick={(event) => { if (event.currentTarget === event.target) requestClose(); }}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-3xl bg-surface p-0 text-on-surface shadow-2xl backdrop:bg-black/55 motion-safe:animate-[thesis-submission-enter_260ms_ease-out_both]"
    >
      <header className="flex items-start gap-3 bg-primary/8 px-5 py-5 sm:px-8 sm:py-6">
        <span className="hidden size-11 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary sm:grid">
          <FileUp className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">{isRevision ? "Manuscript revision" : "New submission"}</p>
          <h2 id={titleId} className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{isRevision ? "Submit a revised version" : "Submit your thesis"}</h2>
        </div>
        <button
          type="button"
          onClick={requestClose}
          disabled={isSubmitting}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-on-surface-variant transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
          aria-label="Close thesis submission"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      <div className="px-5 py-5 sm:px-8 sm:py-6" aria-busy={isSubmitting || isLoading}>
        {isLoading ? (
          <p className="flex items-center gap-3 py-6 text-sm text-on-surface-variant" role="status"><Spinner size="sm" /> Loading your profile…</p>
        ) : restriction ? (
          <p className="rounded-2xl bg-error/8 p-4 text-sm text-error" role="alert">{restriction}</p>
        ) : (
          <>
            <ol aria-label="Submission progress" className={`mb-6 grid gap-2 ${isRevision ? "grid-cols-2" : "grid-cols-3"}`}>
              {steps.map((item, index) => (
                <li key={item} aria-current={step === item ? "step" : undefined} className={`flex min-w-0 items-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition-colors sm:gap-2 sm:px-3 sm:text-sm ${index === activeStep ? "bg-primary/10 text-primary" : "text-on-surface-variant"}`}>
                  <span className={`grid size-6 shrink-0 place-items-center rounded-full ${index <= activeStep ? "bg-primary text-on-primary" : "bg-surface-container"}`} aria-hidden="true">
                    {index < activeStep ? <Check className="h-3.5 w-3.5" /> : index + 1}
                  </span>
                  <span>{STEPS[item].label}</span>
                </li>
              ))}
            </ol>

            <section key={step} className="space-y-5 motion-safe:animate-[thesis-submission-step_220ms_ease-out_both]">
              <div>
                <h3 ref={stepHeadingRef} tabIndex={-1} className="text-lg font-semibold tracking-tight outline-none">{STEPS[step].title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-on-surface-variant">{STEPS[step].description}</p>
              </div>

              {step === "metadata" && (
                <MetadataForm
                  initialData={metadata ?? undefined}
                  program={program}
                  institute={institute}
                  members={members}
                  onNext={(data) => { setMetadata(data); goToStep("upload"); }}
                />
              )}
              {step === "upload" && (
                <UploadThesisDocument
                  file={file}
                  onFileChange={setFile}
                  backLabel={isRevision ? "Cancel" : "Back to details"}
                  onBack={isRevision ? requestClose : () => goToStep("metadata")}
                  onNext={() => goToStep("confirm")}
                />
              )}
              {step === "confirm" && file && (
                <>
                  {isRevision && (
                    <div className="space-y-1.5">
                      <label htmlFor={revisionAbstractId} className="text-sm font-semibold">Revised abstract <span className="font-normal text-on-surface-variant">(optional)</span></label>
                      <Textarea id={revisionAbstractId} rows={4} value={revisionAbstract} disabled={isSubmitting}
                        onChange={(event) => setRevisionAbstract(event.target.value)} helperText="Leave blank to keep the current abstract." />
                    </div>
                  )}
                  {!isRevision && (
                    <label
                      htmlFor={withholdAuthorsId}
                      className="flex cursor-pointer items-start gap-3 rounded-2xl border border-outline-variant bg-surface-container-low p-4"
                    >
                      <input
                        id={withholdAuthorsId}
                        type="checkbox"
                        checked={authorsWithheld}
                        disabled={isSubmitting}
                        onChange={(event) => setAuthorsWithheld(event.target.checked)}
                        className="mt-0.5 size-4 shrink-0 accent-primary"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-on-surface">
                          Keep our names out of MonteAI's AI features
                        </span>
                        <span className="mt-1 block text-sm leading-relaxed text-on-surface-variant">
                          Your names still appear in the library catalog and on the
                          thesis PDF. They are simply not stored in, or sent to, the
                          AI assistant and its search index. Choose this only if your
                          group agreed to it — the research office can change it later.
                        </span>
                      </span>
                    </label>
                  )}
                  <ConfirmGroupInformation metadata={metadata ?? undefined} file={file} mode={mode}
                    isSubmitting={isSubmitting} onBack={() => goToStep("upload")} onSubmit={() => void handleSubmit()} />
                  {submissionError && <p className="text-sm text-error" role="alert">{submissionError}</p>}
                </>
              )}
            </section>
          </>
        )}
      </div>
    </dialog>
  );
}
