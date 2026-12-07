import { useNavigate } from "react-router-dom";
import { SchedulePage } from "@monteai/ui";
import { useUserProfile } from "@monteai/hooks";
import { scheduleService } from "../lib/scheduleService";
import { thesisService } from "../lib/thesisService";
import { facultyService } from "../lib/facultyService";
import { programHeadService } from "../lib/programHeadService";
import { adminService } from "../lib/adminService";
import { panelistScheduleService } from "../lib/panelistScheduleService";
import { profileService } from "../lib/authService";

// Schedule writes are Admin/ProgramHead on the server (ScheduleController),
// so both roles get the editable calendar on the web workspace.
// Creation also lives in the thesis viewer's "Schedule For Defense" action.
export default function Schedule() {
  const navigate = useNavigate();
  const { profile, isLoading } = useUserProfile(profileService);

  if (isLoading || !profile) {
    return <p>Loading...</p>;
  }

  const canEdit = profile.role === "Admin" || profile.role === "ProgramHead";

  return (
    <SchedulePage
      scheduleService={scheduleService}
      thesisService={thesisService}
      scheduledBy={profile.id}
      canEdit={canEdit}
      facultyService={facultyService}
      programHeadService={programHeadService}
      adminService={adminService}
      panelistScheduleService={panelistScheduleService}
      // The detail panel's research title opens the defense's thesis.
      onOpenThesis={(thesisId) => navigate(`/thesis/view/${thesisId}`)}
    />
  );
}
