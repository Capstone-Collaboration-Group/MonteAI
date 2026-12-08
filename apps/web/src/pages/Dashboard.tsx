import { useNavigate } from "react-router-dom";
import { DashboardPage, thesisCatalogNavigationState } from "@monteai/ui";
import { useUserProfile } from "@monteai/hooks";
import { profileService } from "../lib/authService";
import { analyticsService } from "../lib/analyticsService";
import { thesisService } from "../lib/thesisService";

export default function Dashboard() {
  const navigate = useNavigate();
  const { profile, isLoading } = useUserProfile(profileService);

  // ProtectedRoute already resolves the profile; this only guards the very
  // first render so the eyebrow/isAdmin flags are stable.
  if (isLoading) return null;

  const isAdmin = profile?.role === "Admin";

  return (
    <DashboardPage
      thesisService={thesisService}
      analyticsService={analyticsService}
      canViewAnalytics={isAdmin}
      eyebrow={isAdmin ? "Administrator dashboard" : "Program Head dashboard"}
      onBrowseTheses={(status) => navigate("/theses", status ? { state: thesisCatalogNavigationState(status) } : undefined)}
      onOpenSchedule={() => navigate("/schedule")}
      onOpenThesis={(thesisId) => navigate(`/thesis/view/${thesisId}`)}
    />
  );
}
