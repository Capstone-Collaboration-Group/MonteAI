import { FacultyPage } from "@monteai/ui";
import { useUserProfile } from "@monteai/hooks";
import { profileService } from "../lib/authService";
import { accountService } from "../lib/accountService";
import { facultyService } from "../lib/facultyService";
import { programHeadService } from "../lib/programHeadService";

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
