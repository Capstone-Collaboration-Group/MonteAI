// apps/desktop/src/renderer/pages/Dashboard.tsx
//
// The overview itself lives in @monteai/ui (DashboardPage) so the desktop
// console and the web app share one implementation. This wrapper only wires
// the desktop services and router.
import { useNavigate } from "react-router-dom";
import { DashboardPage, thesisCatalogNavigationState } from "@monteai/ui";
import { useUserProfile } from "@monteai/hooks";
import { profileService } from "../lib/authServices";
import { analyticsService } from "../lib/analyticsService";
import { thesisService } from "../lib/thesisService";

export default function Dashboard() {
  const navigate = useNavigate();
  const { profile } = useUserProfile(profileService);

  // GET /analytics/overview is Admin-only on the server, so Program Heads
  // render counts + recent records without a guaranteed 403.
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
