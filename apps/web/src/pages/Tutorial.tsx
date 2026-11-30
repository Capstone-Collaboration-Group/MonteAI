import type { ReactNode } from "react";
import { PageSidebar } from "../components/PageSidebar";
import {
  BookOpen,
  CircleHelp,
  FileText,
  KeyRound,
  Lightbulb,
  Mail,
  Quote,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  Wrench,
} from "lucide-react";

import MonteSklolarGuides, { ContactInformation, FaqGuide } from "../sections/MonteSklolarGuides";
import TutorialHero from "../sections/TutorialHero";
import GettingStarted from "../sections/GettingStarted";
import HowToQuery from "../sections/HowToQuery";
import CitingSources from "../sections/CitingSources";
import TipsBestPractices from "../sections/TipsBestPractices";
import Troubleshooting from "../sections/Troubleshooting";

type TutorialSection = {
  id: string;
  label: string;
  icon: ReactNode;
  children?: readonly TutorialSection[];
};

const TUTORIAL_SECTIONS: readonly TutorialSection[] = [
  {
    id: "monte-skolar-guides",
    label: "MonteSkolar Guide",
    icon: <BookOpen className="h-5 w-5" />,
    children: [
      {
        id: "monte-skolar-guides",
        label: "Access",
        icon: <BookOpen className="h-5 w-5" />,
      },
      {
        id: "manual-access",
        label: "Registration & Login",
        icon: <KeyRound className="h-5 w-5" />,
      },
      {
        id: "student-guide",
        label: "Student Guide",
        icon: <Users className="h-5 w-5" />,
      },
      {
        id: "faculty-guide",
        label: "Faculty Member Guide",
        icon: <FileText className="h-5 w-5" />,
      },
      {
        id: "account-security",
        label: "Account Security",
        icon: <ShieldCheck className="h-5 w-5" />,
      },
    ],
  },
  {
    id: "monte-ai-guides",
    label: "MonteAI Guide",
    icon: <Sparkles className="h-5 w-5" />,
    children: [
      {
        id: "getting-started",
        label: "Getting Started",
        icon: <BookOpen className="h-5 w-5" />,
      },
      {
        id: "how-to-query",
        label: "How to Query",
        icon: <Search className="h-5 w-5" />,
      },
      {
        id: "citing-sources",
        label: "Citing Sources",
        icon: <Quote className="h-5 w-5" />,
      },
      {
        id: "tips-best-practices",
        label: "Tips & Best Practices",
        icon: <Lightbulb className="h-5 w-5" />,
      },
    ],
  },
  {
    id: "troubleshooting",
    label: "Troubleshooting",
    icon: <Wrench className="h-5 w-5" />,
  },
  {
    id: "manual-contact",
    label: "Contact Information",
    icon: <Mail className="h-5 w-5" />,
  },
  {
    id: "manual-troubleshooting",
    label: "Frequently Asked Questions",
    icon: <CircleHelp className="h-5 w-5" />,
  },
];

export default function Tutorial() {
  return (
    <PageSidebar
      sections={TUTORIAL_SECTIONS}
      title="Tutorial & Guide"
      subtitle="MonteSkolar and MonteAI guides"
    >
      <MonteSklolarGuides />
      <TutorialHero />
      <GettingStarted />
      <HowToQuery />
      <CitingSources />
      <TipsBestPractices />
      <Troubleshooting />
      <ContactInformation />
      <FaqGuide />
    </PageSidebar>
  );
}
