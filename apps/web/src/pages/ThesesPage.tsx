// apps/web/src/pages/student/Theses.tsx
import { ThesisCatalogPage } from "@monteai/ui";
import { useUserProfile } from "@monteai/hooks";
import { programFromInstitute } from "@monteai/types";
import { thesisService } from "../lib/thesisService";
import { profileService } from "../lib/authService";
import { useNavigate } from "react-router-dom";

export default function Theses() {
  const navigate = useNavigate();

  // Institute filter seeds from the account's own institute (Admins have none
  // → All Institutes). Gate on profile load: ThesisCatalogPage captures
  // initialProgram in state at mount, so it must be right on first render.
  const { profile, isLoading } = useUserProfile(profileService);
  if (isLoading) return null;

  // Admin (and any profile variant without the field) → null → All Institutes.
  const institute = profile && "institute" in profile ? profile.institute : null;

  return (
    <ThesisCatalogPage
      thesisService={thesisService}
      onViewDetails={(thesisId) => navigate(`/thesis/view/${thesisId}`)}
      initialProgram={programFromInstitute(institute)}
      // no allowedActions, no onThesisAction — web is read-only
    />
  );
}
