import { Toaster, NotFound } from "@monteai/ui";
import { AuthProvider, QueryClientProvider, queryClient } from "@monteai/hooks";
import { MfaSessionProvider } from "./components/MfaSessionProvider";
import { BrowserRouter, Routes, Route, useNavigate } from "react-router-dom";
import AppLayout from "./components/layouts/AppLayout";
import RequireRole from "./components/layouts/RequireRole";
import LandingPage from "./pages/LandingPage";
import { GuestRoute, PendingRegistrationGate, ProtectedRoute } from "@monteai/ui";
import Home from "./pages/Home";
import Chat from "./pages/Chat";
import { auth } from "./lib/firebase";
import About from "./pages/About";
import Tutorial from "./pages/Tutorial";
import DownloadApp from "./pages/DownloadApp";
import Schedule from "./pages/Schedule";
import Register from "./pages/Register";
import SubmitThesis from "./pages/SubmitThesis";
import Login from "./pages/Login";
import Announcements from "./pages/Announcements";
import ResearchGroups from "./pages/ResearchGroups";
import ThesisViewer from "./pages/ThesisViewer";
import Theses from "./pages/ThesesPage";
import { profileService } from "./lib/authService";
import SettingsPage from "./pages/SettingsPage";
import Dashboard from "./pages/Dashboard";
import Faculty from "./pages/Faculty";
import Panelist from "./pages/Panelist";
import { GROUP_ROLES, STAFF_ROLES, SUBMITTER_ROLES } from "./lib/access";

function NotFoundPage() {
  const navigate = useNavigate();
  return <NotFound onGoHome={() => navigate("/")} />;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider auth={auth}>
      <MfaSessionProvider>
      <Toaster />
      <BrowserRouter>
        <Routes>
          {/* Guest-only — completed sessions return to the app. */}
          <Route element={<GuestRoute profileService={profileService} />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/register" element={<Register />} />
            <Route path="/login" element={<Login />} />
          </Route>

          {/* Public — no sidebar */}
          <Route path="/about" element={<About />} />
          <Route path="/tutorial" element={<Tutorial />} />
          <Route path="/download-app" element={<DownloadApp />} />
          
          {/* Pending Firebase signup is NOT a completed application session. */}
          <Route element={<PendingRegistrationGate><ProtectedRoute profileService={profileService}/></PendingRegistrationGate>}>
              <Route element={<AppLayout />}>
              <Route path="/home" element={<Home />} />
              <Route path="/chat/:sessionId?" element={<Chat />} />
              <Route path="/thesis/view/:thesisId" element={<ThesisViewer />} />
              <Route path="/theses" element={<Theses />} />
              <Route path="/announcements" element={<Announcements />} />
              <Route path="/schedule" element={<Schedule />} />
              <Route path="/settings" element={<SettingsPage />} />

              {/* Staff management — Admin + ProgramHead, matching the API. */}
              <Route element={<RequireRole allowed={STAFF_ROLES} />}>
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/faculty" element={<Faculty />} />
                <Route path="/panelist" element={<Panelist />} />
              </Route>

              {/* Manuscript ownership — students and faculty only. */}
              <Route element={<RequireRole allowed={SUBMITTER_ROLES} />}>
                <Route path="/submit" element={<SubmitThesis />} />
              </Route>

              {/* Research groups — staff + students (Guests/Panelists are review-only). */}
              <Route element={<RequireRole allowed={GROUP_ROLES} />}>
                <Route path="/research-groups" element={<ResearchGroups />} />
              </Route>
          </Route>
         
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
      </MfaSessionProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
