import { PanelistPage } from "@monteai/ui";
import { useUserProfile } from "@monteai/hooks";
import { profileService } from "../lib/authService";
import { accountService } from "../lib/accountService";
import { facultyService } from "../lib/facultyService";
import { panelistScheduleService } from "../lib/panelistScheduleService";

export default function Panelist() {
  const { profile, isLoading } = useUserProfile(profileService);

  if (isLoading || !profile) {
    return <p>Loading...</p>;
  }

  return (
    <PanelistPage
      panelistScheduleService={panelistScheduleService}
      facultyService={facultyService}
      accountService={accountService}
      role={profile.role}
    />
  );
}
