// apps/web/src/pages/ThesesPage.tsx
//
// Role-aware catalog shared with the desktop console: Admin gets full thesis
// management, Program Head gets moderation, and students/faculty/panelists
// keep the read-only catalog they had before.
import { useLocation, useNavigate } from "react-router-dom";
import { readThesisCatalogPreset, ThesesManagementPage } from "@monteai/ui";
import { useUserProfile } from "@monteai/hooks";
import { profileService } from "../lib/authService";
import { thesisService } from "../lib/thesisService";

export default function Theses() {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile, isLoading } = useUserProfile(profileService);

  // Gate on profile load: ThesisCatalogPage captures initialProgram in state
  // at mount, so the institute seed must be right on first render.
  if (isLoading) return null;

  return (
    <ThesesManagementPage
      thesisService={thesisService}
      profile={profile}
      catalogPreset={readThesisCatalogPreset(location)}
      onViewDetails={(thesisId) => navigate(`/thesis/view/${thesisId}`)}
    />
  );
}
