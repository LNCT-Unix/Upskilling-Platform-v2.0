import { Navigate, Outlet, useLocation } from "react-router-dom";
import { getCurrentUser, hasLearnerAccess, hasRole, isAuthenticated } from "../../api/auth";

export default function RequireRole({ allowedRoles, loginPath = "/login" }) {
  const location = useLocation();
  const authenticated = isAuthenticated();
  const user = getCurrentUser();

  if (!authenticated || !user) {
    return <Navigate to={loginPath} replace state={{ from: location }} />;
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    const authorized = allowedRoles.some((role) =>
      role === "USER" ? hasLearnerAccess(user) : hasRole(user, role)
    );
    if (!authorized) {
      if (hasRole(user, "MENTOR")) {
        return <Navigate to="/mentor/dashboard" replace />;
      }
      if (hasRole(user, "USER")) {
        return <Navigate to="/dashboard" replace />;
      }
      return <Navigate to="/" replace />;
    }
  }

  return <Outlet />;
}
