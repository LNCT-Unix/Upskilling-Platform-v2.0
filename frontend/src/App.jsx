
import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout';
import RequireRole from './components/auth/RequireRole';
import PrivacyPolicy from "./pages/legal/PrivacyPolicy";
import TermsOfService from "./pages/legal/TermsOfService";
import CookiePolicy from "./pages/legal/CookiePolicy";
import './App.css';

// Lazy-loaded route components
const Landing = lazy(() => import('./components/landing/Landing'));
const Login = lazy(() => import('./components/auth/Login'));
const Signup = lazy(() => import('./components/auth/Signup'));
const MentorLogin = lazy(() => import('./components/mentor/login'));
const MentorSignup = lazy(() => import('./components/mentor/signup'));
const VerifyEmail = lazy(() => import('./components/auth/VerifyEmail'));
const ForgotPassword = lazy(() => import('./components/auth/ForgotPassword'));
const MentorDashboard = lazy(() => import('./components/mentor/MentorDashboard'));
const MentorProfile = lazy(() => import('./components/mentor/MentorProfile'));
const OAuthCallback = lazy(() => import('./components/auth/OAuthCallback'));
const Dashboard = lazy(() => import('./components/dashboard/Dashboard'));
const Assessment = lazy(() => import('./components/assessment/Assessment'));
const SkillGraph = lazy(() => import('./components/skillgraph/SkillGraph'));
const Profile = lazy(() => import('./components/profile/profile'));
const Roadmap = lazy(() => import('./components/roadmap/roadmap'));
const MilestoneAssessment = lazy(() => import('./components/assessment/MilestoneAssessment'));
const GitHubAssessment = lazy(() => import('./components/github/GithubAssessment'));
const MajorProject = lazy(() => import('./components/majorproject/MajorProject'));

// Coding workspace
const CodingWorkspace = lazy(() => import('./components/coding/CodingWorkspace'));
const CodeVerification = lazy(() => import('./components/coding/CodeVerification'));

// Loading fallback component
function PageLoader() {
  return (
    <div className="flex h-64 w-full items-center justify-center">
      <div className="flex items-center gap-3">
        <div className="h-6 w-6 animate-spin rounded-full border-3 border-violet-600 border-t-transparent" />
        <span className="text-sm font-medium text-slate-500">
          Loading page...
        </span>
      </div>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Public standalone pages */}
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/mentor/login" element={<MentorLogin />} />
          <Route path="/mentor/signup" element={<MentorSignup />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/oauth2/callback" element={<OAuthCallback />} />

          {/* Full-screen coding workspace */}
          <Route element={<RequireRole allowedRoles={["USER"]} />}>
            <Route
              path="/coding-workspace/:skillId"
              element={<CodingWorkspace />}
            />

            {/* GitHub code verification test */}
            <Route
              path="/coding-verify/:skillSlug"
              element={<CodeVerification />}
            />
          </Route>

          {/* Application pages sharing persistent Navbar */}
          <Route element={<AppLayout />}>
            <Route element={<RequireRole allowedRoles={["USER"]} />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/assessment" element={<Assessment />} />
              <Route path="/skills" element={<SkillGraph />} />
              <Route path="/roadmap" element={<Roadmap />} />
              <Route path="/major-project" element={<MajorProject />} />
              <Route path="/github-assessment" element={<GitHubAssessment />} />
              <Route path="/github-assessment/:skillSlug" element={<GitHubAssessment />} />
              <Route path="/MilestoneAssessment" element={<MilestoneAssessment />} />
              <Route path="/milestone-assessment/:skillId" element={<MilestoneAssessment />} />
            </Route>

            <Route element={<RequireRole allowedRoles={["MENTOR"]} loginPath="/mentor/login" />}>
              <Route path="/mentor/dashboard" element={<MentorDashboard />} />
              <Route path="/mentor/profile" element={<MentorProfile />} />
            </Route>

            <Route element={<RequireRole />}>
              <Route path="/profile" element={<Profile />} />
            </Route>

            {/* Temporary local preview route for GitHub Repository UI without login or GitHub auth */}
            <Route path="/github/repo-preview" element={<Profile repoPreview />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/terms-of-service" element={<TermsOfService />} />
            <Route path="/cookie-policy" element={<CookiePolicy />} />
          </Route>

          {/* Catch-all redirect */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
