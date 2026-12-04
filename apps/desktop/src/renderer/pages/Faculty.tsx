// apps/desktop/src/renderer/pages/Faculty.tsx
import { FacultyPage } from "@monteai/ui";
import { useUserProfile } from "@monteai/hooks";
import { facultyService } from "../lib/facultyService";
import { programHeadService } from "../lib/programHeadService";
import { accountService } from "../lib/accountService";
import { profileService } from "../lib/authServices";

export default function Faculty() {
  const { profile, isLoading } = useUserProfile(profileService);

  if (isLoading || !profile) {
    return <p>Loading...</p>;
  }

  return (
    <FacultyPage
      facultyService={facultyService}
      programHeadService={programHeadService}
      accountService={accountService}
      role={profile.role}
    />
  );
}
