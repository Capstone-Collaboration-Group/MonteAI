import {
  BookOpen,
  CalendarDays,
  ClipboardList,
  Cpu,
  FlaskConical,
  GraduationCap,
  Megaphone,
  ShieldCheck,
  UserCog,
  Users,
  Wallet,
} from "lucide-react";

interface AnnouncementCategoryIconProps {
  category: string;
  className?: string;
}

/**
 * Category glyph shared by the list row and the announcement header. Icons are
 * rendered directly (instead of storing a component in a render-time variable)
 * so the React Compiler hooks rules stay satisfied.
 */
export function AnnouncementCategoryIcon({ category, className }: AnnouncementCategoryIconProps) {
  const common = { className, "aria-hidden": true } as const;

  switch (category) {
    case "Academic":
      return <GraduationCap {...common} />;
    case "Research":
      return <FlaskConical {...common} />;
    case "Thesis Defense":
      return <ShieldCheck {...common} />;
    case "Administrative":
      return <ClipboardList {...common} />;
    case "Event":
      return <CalendarDays {...common} />;
    case "Student Affairs":
      return <Users {...common} />;
    case "Faculty Affairs":
      return <UserCog {...common} />;
    case "Library":
      return <BookOpen {...common} />;
    case "Financial":
      return <Wallet {...common} />;
    case "IT & Technology":
      return <Cpu {...common} />;
    default:
      return <Megaphone {...common} />;
  }
}
