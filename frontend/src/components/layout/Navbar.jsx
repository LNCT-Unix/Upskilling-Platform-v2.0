import { Link, useLocation, useNavigate } from "react-router-dom";
import { User } from "lucide-react";
import logo from "../../assets/octobyte-logo.jpeg";
import {
  canSwitchRoles,
  getCurrentUser,
  isAuthenticated,
  logoutSession,
  setActiveRole,
} from "../../api/auth";

const NAV_ITEMS = [
  { label: "Dashboard", path: "/dashboard" },
  { label: "Take IRT Test", path: "/assessment" },
  { label: "View Skill Graph", path: "/skills" },
  { label: "Roadmap", path: "/roadmap" },
];

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const loggedIn = isAuthenticated();
  const currentUser = getCurrentUser();
  const showRoleSwitcher = canSwitchRoles(currentUser);
  const isMentorExperience = location.pathname.startsWith("/mentor");
  const profilePath = isMentorExperience ? "/mentor/profile" : "/profile";
  const isProfileActive =
    location.pathname === "/profile" || location.pathname === "/mentor/profile";

  async function handleAuthClick() {
    if (loggedIn) {
      await logoutSession();
      navigate("/login");
    } else {
      navigate("/login");
    }
  }

  return (
    <header className="sticky top-0 z-50 flex shrink-0 flex-col bg-white shadow-sm border-b border-slate-100">
      <div className="flex items-center justify-between px-8 py-4">
        <div
          onClick={() => navigate(isMentorExperience ? "/mentor/dashboard" : "/dashboard")}
          className="flex items-center gap-3 select-none cursor-pointer"
        >
          <img
            src={logo}
            alt="OctoByte Logo"
            className="h-12 w-auto object-contain"
          />
        </div>

        {!isMentorExperience && (
          <nav className="flex gap-8">
            {NAV_ITEMS.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.label}
                  to={item.path}
                  className={
                    isActive
                      ? "border-b-2 border-violet-600 pb-1 font-semibold text-violet-600"
                      : "pb-1 font-medium text-slate-600 hover:text-violet-600 transition-colors"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}

        <div className="flex items-center gap-3">
          {loggedIn && showRoleSwitcher && (
            <div
              role="group"
              aria-label="Experience switcher"
              className="flex items-center rounded-full bg-slate-100 p-1 text-xs font-semibold"
            >
              <button
                type="button"
                onClick={() => {
                  setActiveRole("USER");
                  navigate("/dashboard");
                }}
                className={`rounded-full px-3 py-1.5 transition-colors cursor-pointer ${
                  !isMentorExperience
                    ? "bg-white text-violet-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Learner
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveRole("MENTOR");
                  navigate("/mentor/dashboard");
                }}
                className={`rounded-full px-3 py-1.5 transition-colors cursor-pointer ${
                  isMentorExperience
                    ? "bg-white text-violet-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Mentor
              </button>
            </div>
          )}

          <Link
            to={profilePath}
            aria-label="Profile"
            title={currentUser?.fullName ? `${currentUser.fullName} - Profile` : "Profile"}
            className={
              isProfileActive
                ? "flex h-10 w-10 items-center justify-center rounded-full bg-violet-100 text-violet-700 ring-2 ring-violet-600 transition-colors"
                : "flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-violet-50 hover:text-violet-600 transition-colors"
            }
          >
            <User className="h-5 w-5" />
          </Link>
          <button
            onClick={handleAuthClick}
            className="rounded-full bg-violet-600 px-5 py-2 font-semibold text-white hover:bg-violet-700 transition-colors cursor-pointer"
          >
            {loggedIn ? "Sign Out" : "Sign In"}
          </button>
        </div>
      </div>
    </header>
  );
}
