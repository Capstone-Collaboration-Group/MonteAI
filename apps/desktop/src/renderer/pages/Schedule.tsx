import { useNavigate } from "react-router-dom";
import { SchedulePage } from "@monteai/ui";
import { useUserProfile } from "@monteai/hooks";
import { scheduleService } from "../lib/scheduleService";
import { thesisService } from "../lib/thesisService";
import { facultyService } from "../lib/facultyService";
import { programHeadService } from "../lib/programHeadService";
import { adminService } from "../lib/adminService";
import { panelistScheduleService } from "../lib/panelistScheduleService";
import { profileService } from "../lib/authServices";

export default function Schedule() {
  const navigate = useNavigate();
  const { profile, isLoading } = useUserProfile(profileService);

  if (isLoading || !profile) {
    return <p>Loading...</p>;
  }

  return (
    <SchedulePage
      scheduleService={scheduleService}
      thesisService={thesisService}
      scheduledBy={profile.id}
      // Matches ScheduleController's write policy (Admin,ProgramHead).
      canEdit={profile.role === "Admin" || profile.role === "ProgramHead"}
      facultyService={facultyService}
      programHeadService={programHeadService}
      adminService={adminService}
      panelistScheduleService={panelistScheduleService}
      // HashRouter route for the full-screen thesis reader.
      onOpenThesis={(thesisId) => navigate(`/thesis/view/${thesisId}`)}
    />
  );
}
