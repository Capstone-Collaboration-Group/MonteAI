import type { ReactNode } from "react";
import {
  ArrowRight,
  Check,
  CircleHelp,
  Download,
  FileText,
  KeyRound,
  Mail,
  Monitor,
  Phone,
  ShieldCheck,
  Smartphone,
  Users,
} from "lucide-react";
import { ImageLightbox } from "../components/ImageLightbox";
import researchGroupsScreenshot from "../assets/research-groups-guide.svg";
import researchGroupMembersScreenshot from "../assets/research-group-members-guide.svg";
import thesisSubmissionScreenshot from "../assets/thesis-submission-guide.svg";
import thesisUploadScreenshot from "../assets/thesis-upload-guide.svg";
import thesisReviewScreenshot from "../assets/thesis-review-guide.svg";
import studentScheduleScreenshot from "../assets/student-schedule-guide.svg";
import studentAnnouncementsScreenshot from "../assets/student-announcements-guide.svg";
import studentThesisCatalogScreenshot from "../assets/student-thesis-catalog-guide.svg";
import accountSecurityScreenshot from "../assets/account-security-guide.svg";

type GuideScreenshotProps = {
  title: string;
  imageSrc: string;
  aspectRatio?: string;
};

function GuideScreenshot({ title, imageSrc, aspectRatio }: GuideScreenshotProps) {
  return (
    <figure className="min-w-0 self-start">
      <ImageLightbox src={imageSrc} alt={title} aspectRatio={aspectRatio} />
      <figcaption className="mt-2 text-center text-xs text-on-surface-variant">
        {title}
      </figcaption>
    </figure>
  );
}

type GuideCardProps = {
  title: string;
  screenshots?: GuideScreenshotProps[];
  screenshotsLayout?: "stack" | "side-by-side";
  children: ReactNode;
};

function GuideCard({
  title,
  screenshots,
  screenshotsLayout = "stack",
  children,
}: GuideCardProps) {
  return (
    <article className="space-y-5 rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm sm:p-6">
      <div>
        <h3 className="text-xl font-bold text-on-surface">{title}</h3>
        <div className="mt-4 text-sm leading-7 text-on-surface-variant">
          {children}
        </div>
      </div>
      {screenshots?.length ? (
        <div
          className={`grid items-start gap-4 ${
            screenshots.length > 1 && screenshotsLayout === "side-by-side"
              ? "md:grid-cols-[1.65fr_0.85fr]"
              : ""
          }`}
        >
          {screenshots.map((screenshot) => (
            <GuideScreenshot key={screenshot.title} {...screenshot} />
          ))}
        </div>
      ) : null}
    </article>
  );
}

type GuideSectionProps = {
  id: string;
  title: string;
  description?: string;
  icon: ReactNode;
  children: ReactNode;
};

function GuideSection({
  id,
  title,
  description,
  icon,
  children,
}: GuideSectionProps) {
  return (
    <section
      id={id}
      className="scroll-mt-24 space-y-6 py-10"
      aria-labelledby={`${id}-heading`}
    >
      <div>
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary">
            {icon}
          </span>
          <h2
            id={`${id}-heading`}
            className="text-2xl font-bold text-on-surface sm:text-3xl"
          >
            {title}
          </h2>
        </div>
        {description && (
          <p className="mt-3 max-w-3xl leading-7 text-on-surface-variant">
            {description}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

type AccessCardProps = {
  title: string;
  audience: string;
  icon: ReactNode;
  children: ReactNode;
};

function AccessCard({ title, audience, icon, children }: AccessCardProps) {
  return (
    <article className="rounded-2xl border border-outline-variant/70 bg-surface p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-container-low text-primary">
          {icon}
        </span>
        <div>
          <h3 className="font-bold text-primary">{title}</h3>
          <p className="text-sm text-on-surface-variant">{audience}</p>
        </div>
      </div>
      <div className="mt-4 border-t border-outline-variant/60 pt-3 text-sm leading-6 text-on-surface-variant">
        {children}
      </div>
    </article>
  );
}

const troubleshootingItems = [
  {
    question: "I cannot log in. What should I check?",
    answer:
      "Confirm your registered email address and password. If you have forgotten your password, use the Forgot Password option.",
  },
  {
    question: "Why is my authentication code invalid?",
    answer:
      "Check that you are using the current code from your authenticator app and that your device time is correct.",
  },
  {
    question: "Why cannot I upload my thesis?",
    answer:
      "Check that the document is a PDF and meets the upload file-size requirements.",
  },
  {
    question: "My thesis submission failed. What should I do?",
    answer:
      "For student submissions, confirm you are a research-group leader, that you belong to a group, and that all required information is complete. Then try again.",
  },
  {
    question: "Why is information not loading?",
    answer:
      "Refresh the page or restart the app. If the issue continues, report it to IT support.",
  },
  {
    question: "Can I use MonteSkolar offline?",
    answer:
      "No. An internet connection is required to access the system features.",
  },
  {
    question: "A thesis PDF is not loading. What can I try?",
    answer: "Refresh the page and check your internet connection.",
  },
];

const downloadSteps = [
  {
    title: "Open “Download App”",
    description: "Choose Download App from the website’s top menu.",
  },
  {
    title: "Tap “Download APK”",
    description: "Select the download button on the app page.",
  },
  {
    title: "Open and install",
    description: "Open the downloaded APK from Downloads, then tap Install.",
  },
];

export default function MonteSkolarGuides() {
  return (
    <div className="divide-y divide-outline-variant/70">
      <section
        id="monte-skolar-guides"
        className="scroll-mt-24 overflow-hidden rounded-3xl"
        aria-labelledby="monte-skolar-guides-heading"
      >
        <div className="relative isolate overflow-hidden bg-primary px-6 py-8 text-on-primary sm:px-9 sm:py-10 lg:grid lg:min-h-80 lg:grid-cols-2 lg:items-center lg:gap-8">
          <div
            aria-hidden="true"
            className="absolute -right-20 -top-32 -z-10 h-80 w-80 rounded-full bg-primary-container/60"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-40 right-1/4 -z-10 h-72 w-72 rounded-full bg-primary-container/50"
          />
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-on-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em]">
              <span className="h-2 w-2 rounded-full bg-status-pending" />
              MonteSkolar | Guide
            </p>
            <h2
              id="monte-skolar-guides-heading"
              className="mt-5 font-serif text-4xl leading-tight sm:text-5xl"
            >
              Your thesis.
              <span className="block text-status-pending">Your next step.</span>
            </h2>
            <p className="mt-4 max-w-md leading-7 text-on-primary/85">
              A quick guide to the MonteSkolar website and student Android app.
            </p>
            <span className="mt-5 inline-flex rounded-full bg-status-pending px-5 py-2 text-xs font-extrabold tracking-wider text-on-surface">
              WEB / MOBILE
            </span>
          </div>

          <div
            className="relative mx-auto mt-8 w-full max-w-md pb-4 pr-8 lg:mt-0"
            aria-hidden="true"
          >
            <div className="overflow-hidden rounded-2xl border border-outline-variant/60 bg-surface p-3 shadow-2xl">
              <div className="mb-3 flex items-center gap-1.5 border-b border-outline-variant/40 pb-2">
                <span className="h-2 w-2 rounded-full bg-status-approved" />
                <span className="h-2 w-2 rounded-full bg-secondary-container" />
                <span className="h-2 w-2 rounded-full bg-outline-variant" />
                <span className="ml-2 h-2 w-2/5 rounded-full bg-surface-container-high" />
              </div>
              <div className="grid grid-cols-[0.7fr_1.3fr] gap-3">
                <div className="space-y-2 rounded-lg bg-primary p-3">
                  <div className="h-3 w-3 rounded-full bg-status-pending" />
                  <div className="h-1.5 rounded-full bg-on-primary/70" />
                  <div className="h-1.5 w-4/5 rounded-full bg-on-primary/50" />
                  <div className="h-1.5 w-3/5 rounded-full bg-on-primary/50" />
                </div>
                <div className="space-y-2 py-1 text-on-surface">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-primary">
                    Student workspace
                  </p>
                  <p className="text-xs font-bold">Good day, Student</p>
                  <div className="rounded-md border border-outline-variant/60 p-2">
                    <span className="block h-1.5 w-2/3 rounded-full bg-primary/70" />
                    <span className="mt-2 block h-1.5 w-full rounded-full bg-surface-container-high" />
                  </div>
                  <div className="h-1.5 w-1/2 rounded-full bg-secondary" />
                </div>
              </div>
            </div>
            <div className="absolute -bottom-1 right-0 w-24 rounded-[1.25rem] border-4 border-on-surface bg-surface p-2 shadow-xl sm:w-28">
              <div className="rounded-[0.8rem] bg-surface-container-low p-2">
                <div className="mx-auto mb-2 h-1 w-6 rounded-full bg-outline-variant" />
                <div className="rounded-md bg-primary px-2 py-2 text-[7px] font-bold text-on-primary">
                  MY LIBRARY
                  <span className="mt-1 block rounded bg-surface p-1 text-[6px] text-primary">
                    Find a thesis
                  </span>
                </div>
                <div className="mt-1.5 h-4 rounded border border-outline-variant/60 bg-surface" />
              </div>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-low px-5 py-7 sm:px-8 sm:py-8">
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-primary">
            How to Access MonteSkolar?
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <AccessCard
              title="Website / browser"
              audience="For students and faculty"
              icon={<Monitor className="h-5 w-5" />}
            >
              <ul className="space-y-2">
                <li className="flex gap-2">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-secondary" />
                  Use a browser to sign in and open your workspace.
                </li>
                <li className="flex gap-2">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-secondary" />
                  Browse theses, review your work, and check updates.
                </li>
              </ul>
            </AccessCard>
            <AccessCard
              title="Android app / mobile"
              audience="For students only"
              icon={<Smartphone className="h-5 w-5" />}
            >
              <ul className="space-y-2">
                <li className="flex gap-2">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-secondary" />
                  Access student tools on your Android phone.
                </li>
                <li className="flex gap-2">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-secondary" />A
                  stable internet connection is required.
                </li>
              </ul>
            </AccessCard>
          </div>

          <div className="mt-5 rounded-2xl bg-primary-container p-5 text-on-primary sm:p-6">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.15em] text-status-pending">
                  Student Android app
                </p>
                <h3 className="mt-1 text-xl font-bold">
                  Get the app in three quick clicks
                </h3>
              </div>
              <a
                href="/download-app"
                className="mt-3 inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-full bg-on-primary/10 px-4 py-2 text-xs font-bold text-on-primary transition hover:bg-on-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-primary sm:mt-0 sm:self-auto"
              >
                Open Download App
                <Download className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {downloadSteps.map((step, index) => (
                <div
                  key={step.title}
                  className="flex min-h-24 gap-3 rounded-xl bg-surface p-4 text-on-surface"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-container-low text-xs font-extrabold text-primary">
                    {index + 1}
                  </span>
                  <div>
                    <p className="font-bold">{step.title}</p>
                    <p className="mt-1 text-xs leading-5 text-on-surface-variant">
                      {step.description}
                    </p>
                  </div>
                  {index < downloadSteps.length - 1 && (
                    <ArrowRight
                      className="ml-auto hidden h-5 w-5 shrink-0 self-center text-status-pending xl:block"
                      aria-hidden="true"
                    />
                  )}
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-on-primary/80">
              For students on Android. A stable internet connection is needed to
              use MonteSkolar features.
            </p>
          </div>
        </div>
      </section>

      <GuideSection
        id="manual-access"
        title="Registration & Login"
        description="Open the MonteSkolar web portal, create and verify your account, then sign in with your registered email and password."
        icon={<KeyRound className="h-5 w-5" aria-hidden="true" />}
      >
        <div className="grid gap-5 md:grid-cols-2">
          <GuideCard title="Create an account">
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Visit{" "}
                <a
                  href="https://monte-skolar.vercel.app/"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
                >
                  monte-skolar.vercel.app
                </a>{" "}
                and open the registration page.
              </li>
              <li>
                Enter the required information and accept the privacy notice and
                terms.
              </li>
              <li>
                Select Create Account and complete the verification for your
                role.
              </li>
            </ol>
            <ul className="mt-3 list-disc space-y-1 pl-5">
              <li>Students: have your school ID ready for OCR verification.</li>
              <li>Faculty: enter the OTP sent to your email.</li>
            </ul>
          </GuideCard>
          <GuideCard title="Log in">
            <ol className="list-decimal space-y-2 pl-5">
              <li>Open the Login page.</li>
              <li>
                Enter your registered email address and password, then select
                Login.
              </li>
              <li>
                If two-factor authentication is enabled, enter the requested
                code.
              </li>
              <li>
                After successful verification, MonteSkolar opens your dashboard.
              </li>
            </ol>
            <p className="mt-3">
              If your credentials are rejected, check them carefully or use the
              Forgot Password option.
            </p>
          </GuideCard>
        </div>
      </GuideSection>

      <GuideSection
        id="student-guide"
        title="Student Guide"
        description="Use the student workspace to coordinate your group, submit and revise a thesis, and keep up with research activities."
        icon={<Users className="h-5 w-5" aria-hidden="true" />}
      >
        <div className="grid gap-5">
          <GuideCard
            title="Workspace & research groups"
            screenshotsLayout="side-by-side"
            screenshots={[
              {
                title: "Research Groups overview",
                imageSrc: researchGroupsScreenshot,
              },
              {
                title: "Members and student invitation",
                imageSrc: researchGroupMembersScreenshot,
                aspectRatio: "607 / 665",
              },
            ]}
          >
            <ul className="list-disc space-y-2 pl-5">
              <li>
                The Student Workspace is your starting point; use the sidebar
                tabs to open features.
              </li>
              <li>
                Open Research Groups and select New Group. Enter the group name
                and research title, then create it.
              </li>
              <li>
                The group creator becomes its leader. Use the group controls to
                review, edit, or delete it, and Members to invite groupmates.
              </li>
            </ul>
          </GuideCard>
          <GuideCard
            title="Submit and review your thesis"
            screenshots={[
              {
                title: "Thesis submission metadata form",
                imageSrc: thesisSubmissionScreenshot,
                aspectRatio: "1267 / 615",
              },
              {
                title: "Upload thesis document",
                imageSrc: thesisUploadScreenshot,
                aspectRatio: "842 / 484",
              },
              {
                title: "Thesis review and comments",
                imageSrc: thesisReviewScreenshot,
                aspectRatio: "1443 / 660",
              },
            ]}
          >
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                As a research-group leader, open Thesis Submission and select
                Submit Thesis.
              </li>
              <li>
                Enter the thesis title and abstract, then upload the thesis
                document as a PDF.
              </li>
              <li>
                After submission, the thesis review page opens. Use the timeline
                to check status and the sections menu to navigate.
              </li>
              <li>
                Upload revised versions when needed. Resolve panelist comments
                with a note, then generate proceedings to download the defense
                record.
              </li>
            </ol>
          </GuideCard>
          <GuideCard
            title="Schedules, announcements & thesis catalog"
            screenshots={[
              {
                title: "Defense schedule and details",
                imageSrc: studentScheduleScreenshot,
                aspectRatio: "1397 / 700",
              },
              {
                title: "Announcements overview",
                imageSrc: studentAnnouncementsScreenshot,
                aspectRatio: "1439 / 656",
              },
              {
                title: "Thesis catalog",
                imageSrc: studentThesisCatalogScreenshot,
                aspectRatio: "1518 / 702",
              },
            ]}
          >
            <ul className="list-disc space-y-2 pl-5">
              <li>
                Check the notification bell for a defense notice, then open
                Schedules and select your group’s calendar entry for details.
              </li>
              <li>
                Read Announcements for updates from the program head and
                Research Department.
              </li>
              <li>
                Open Find Thesis to view your submissions and browse published
                theses for research references.
              </li>
            </ul>
          </GuideCard>
        </div>
      </GuideSection>

      <GuideSection
        id="faculty-guide"
        title="Faculty Member Guide"
        description="Faculty can submit and review thesis documents same flow with student only on web and use the repository and research information pages."
        icon={<FileText className="h-5 w-5" aria-hidden="true" />}
      >
        <div className="grid gap-5 md:grid-cols-2">
          <GuideCard title="Submit and review a thesis">
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Open Thesis Submission, select Submit Thesis, and enter the
                title and abstract.
              </li>
              <li>
                Upload the thesis document as a PDF. The review page opens after
                successful submission.
              </li>
              <li>
                Use the timeline and sections menu to review progress and
                navigate the document.
              </li>
              <li>
                Upload revised versions, respond to Research Department
                comments, and generate proceedings.
              </li>
            </ol>
          </GuideCard>
          <GuideCard title="Browse research information">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                Find Thesis shows your submissions and the catalog of published
                theses.
              </li>
              <li>
                Announcements shares updates from the program head and Research
                Department.
              </li>
              <li>
                Research Groups lists student groups, while Schedules shows
                upcoming defense dates and details.
              </li>
            </ul>
          </GuideCard>
        </div>
      </GuideSection>

      <GuideSection
        id="account-security"
        title="Account Security"
        description="Change your password and optionally enable two-factor authentication from Settings."
        icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
      >
        <div className="grid gap-5">
          <article className="rounded-2xl border border-outline-variant/70 bg-surface p-5 sm:p-6">
            <ol className="list-decimal space-y-3 pl-5 leading-7 text-on-surface-variant">
              <li>Open Settings and enter your current password.</li>
              <li>Enter and confirm your new password.</li>
              <li>
                To enable two-factor authentication, install an authenticator
                app and scan the QR code.
              </li>
              <li>
                If you cannot scan the QR code, enter the provided key instead.
              </li>
              <li>Look for the confirmation notification after the update.</li>
            </ol>
          </article>
          <GuideScreenshot
            title="Settings and account security"
            imageSrc={accountSecurityScreenshot}
            aspectRatio="1085 / 764"
          />
        </div>
      </GuideSection>

      <GuideSection
        id="manual-troubleshooting"
        title="Frequently Asked Questions"
        description="Try these checks first when you run into a common account or document issue."
        icon={<CircleHelp className="h-5 w-5" aria-hidden="true" />}
      >
        <div className="space-y-3">
          {troubleshootingItems.map(({ question, answer }) => (
            <details
              key={question}
              className="group rounded-xl border border-outline-variant/70 bg-surface p-4 open:bg-surface-container-low"
            >
              <summary className="cursor-pointer font-semibold text-on-surface marker:text-primary">
                {question}
              </summary>
              <p className="mt-3 leading-7 text-on-surface-variant">{answer}</p>
            </details>
          ))}
        </div>
      </GuideSection>

    </div>
  );
}

export function ContactInformation() {
  return (
    <GuideSection
      id="manual-contact"
      title="Contact Information"
      description="For technical concerns or account issues, contact the support persons listed in the user manuals."
      icon={<Mail className="h-5 w-5" aria-hidden="true" />}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <article className="rounded-2xl border border-outline-variant/70 bg-surface p-5">
          <h3 className="font-bold text-on-surface">
            Charles Bernard B. Balaguer
          </h3>
          <a
            href="mailto:charlesbernard.balaguer.041504@gmail.com"
            className="mt-2 inline-flex break-all text-primary underline underline-offset-2"
          >
            <Mail className="mr-2 mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
            charlesbernard.balaguer.041504@gmail.com
          </a>
        </article>
        <article className="rounded-2xl border border-outline-variant/70 bg-surface p-5">
          <h3 className="font-bold text-on-surface">Liyo P. Wang</h3>
          <a
            href="tel:09484020775"
            className="mt-2 inline-flex items-center text-primary underline underline-offset-2"
          >
            <Phone className="mr-2 h-4 w-4" aria-hidden="true" />
            09484020775
          </a>
          <a
            href="mailto:liyowang31@gmail.com"
            className="mt-2 flex break-all text-primary underline underline-offset-2"
          >
            <Mail className="mr-2 mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
            liyowang31@gmail.com
          </a>
        </article>
      </div>
    </GuideSection>
  );
}
