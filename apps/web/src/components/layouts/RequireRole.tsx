import { Navigate, Outlet } from "react-router-dom";
import { useUserProfile } from "@monteai/hooks";
import { hasRole, type AppRole } from "../../lib/access";
import { profileService } from "../../lib/authService";
import AccessDenied from "./AccessDenied";

interface RequireRoleProps {
  allowed: readonly AppRole[];
}

/**
 * Role guard for nested routes. Mounted INSIDE AppLayout so the shell stays
 * visible; sits under ProtectedRoute, so the profile query is already cached
 * and this adds no network request.
 */
export default function RequireRole({ allowed }: RequireRoleProps) {
  const { profile, isLoading } = useUserProfile(profileService);

  if (isLoading) return null;
  if (!profile) return <Navigate to="/login" replace />;
  if (!hasRole(profile.role, allowed)) return <AccessDenied />;

  return <Outlet />;
}
