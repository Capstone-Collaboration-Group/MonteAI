import { PanelistPage } from "@monteai/ui";
import { useUserProfile } from "@monteai/hooks";
import { panelistScheduleService } from "../lib/panelistScheduleService";
import { facultyService } from "../lib/facultyService";
import { accountService } from "../lib/accountService";
import { profileService } from "../lib/authServices";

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
