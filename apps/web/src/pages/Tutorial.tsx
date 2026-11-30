import { PageSidebar } from "../components/PageSidebar";
import {
  BookOpen,
  CircleHelp,
  FileText,
  Lightbulb,
  Mail,
  Search,
  ShieldCheck,
  Users,
  Wrench,
  Quote,
} from "lucide-react";

import MonteSkolarGuides, {
  ContactInformation,
} from "../sections/MonteSkolarGuides";
import TutorialHero from "../sections/TutorialHero";
import GettingStarted from "../sections/GettingStarted";
import HowToQuery from "../sections/HowToQuery";
import CitingSources from "../sections/CitingSources";
import TipsBestPractices from "../sections/TipsBestPractices";

const TUTORIAL_SECTIONS = [
  {
    id: "monte-skolar-guides",
    label: "MonteSkolar Guides",
    icon: <BookOpen className="h-5 w-5" />,
  },
  {
    id: "manual-access",
    label: "Registration & Login",
    icon: <ShieldCheck className="h-5 w-5" />,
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
  {
    id: "manual-troubleshooting",
    label: "Frequently Asked Questions",
    icon: <CircleHelp className="h-5 w-5" />,
  },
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
] as const;

export default function Tutorial() {
  return (
    <PageSidebar
      sections={TUTORIAL_SECTIONS}
      title="Tutorial & Guide"
      subtitle="MonteSkolar and MonteAI guides"
    >
      <MonteSkolarGuides />
      <TutorialHero />
      <GettingStarted />
      <HowToQuery />
      <CitingSources />
      <TipsBestPractices />
      <ContactInformation />
    </PageSidebar>
  );
}
