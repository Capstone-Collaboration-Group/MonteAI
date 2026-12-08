// apps/desktop/src/renderer/pages/Theses.tsx
//
// The role-aware catalog (Admin full CRUD, Program Head moderation) lives in
// @monteai/ui (ThesesManagementPage) so the desktop console and the web app
// share one implementation. This wrapper only wires services and routing.
import { useLocation, useNavigate } from "react-router-dom";
import { readThesisCatalogPreset, ThesesManagementPage } from "@monteai/ui";
import { useUserProfile } from "@monteai/hooks";
import { profileService } from "../lib/authServices";
import { thesisService } from "../lib/thesisService";

export default function Theses() {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile, isLoading } = useUserProfile(profileService);

  // Profile gates the first render: initialProgram is captured in state by
  // ThesisCatalogPage at mount, so the institute seed must be correct then.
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
