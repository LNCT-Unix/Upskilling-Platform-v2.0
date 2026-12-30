import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import RequireRole from "../components/auth/RequireRole";
import Login from "../components/auth/Login";
import Navbar from "../components/layout/Navbar";
import MentorDashboard from "../components/mentor/MentorDashboard";
import MentorProfile from "../components/mentor/MentorProfile";
import Profile from "../components/profile/profile";
import { getCurrentUser, setAuthSession } from "../api/auth";

describe("Phase 4: Role-Based Navigation, Mentor Activation & Dashboard Integration", () => {
  beforeEach(() => {
    localStorage.clear();
    document.cookie = "XSRF-TOKEN=test-csrf-token; path=/";
    vi.restoreAllMocks();
  });

  it("redirects unauthenticated users from protected routes to login", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route element={<RequireRole allowedRoles={["USER"]} />}>
            <Route path="/dashboard" element={<div>Student Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Login Page")).toBeInTheDocument();
  });

  it("enforces USER-only, MENTOR-only, dual-role, and ADMIN route access", () => {
    // USER-only cannot access /mentor/dashboard -> redirected to /dashboard
    setAuthSession(null, { id: "u-1", email: "u@example.com", roles: ["USER"] });
    const { unmount: unmount1 } = render(
      <MemoryRouter initialEntries={["/mentor/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<div>Student Dashboard</div>} />
          <Route element={<RequireRole allowedRoles={["MENTOR"]} loginPath="/mentor/login" />}>
            <Route path="/mentor/dashboard" element={<div>Mentor Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText("Student Dashboard")).toBeInTheDocument();
    unmount1();

    // MENTOR account also has access to Learner /dashboard without separate USER registration
    setAuthSession(null, { id: "m-1", email: "m@example.com", roles: ["MENTOR"] });
    const { unmount: unmount2 } = render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/mentor/dashboard" element={<div>Mentor Dashboard</div>} />
          <Route element={<RequireRole allowedRoles={["USER"]} />}>
            <Route path="/dashboard" element={<div>Student Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText("Student Dashboard")).toBeInTheDocument();
    unmount2();

    // Dual-role USER + MENTOR can access both
    setAuthSession(null, { id: "d-1", email: "d@example.com", roles: ["USER", "MENTOR"] });
    const { unmount: unmount3 } = render(
      <MemoryRouter initialEntries={["/mentor/dashboard"]}>
        <Routes>
          <Route element={<RequireRole allowedRoles={["MENTOR"]} />}>
            <Route path="/mentor/dashboard" element={<div>Mentor Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText("Mentor Dashboard")).toBeInTheDocument();
    unmount3();

    // ADMIN can access authenticated shared routes like /profile
    setAuthSession(null, { id: "a-1", email: "admin@example.com", roles: ["ADMIN"] });
    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <Routes>
          <Route element={<RequireRole />}>
            <Route path="/profile" element={<div>Profile Page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText("Profile Page")).toBeInTheDocument();
  });

  it("shows experience switcher for MENTOR and dual-role users, updates activeRole without mutating roles, and hides for USER-only", () => {
    setAuthSession(null, { id: "m-1", email: "m@example.com", roles: ["MENTOR"], activeRole: "MENTOR" });
    const { unmount: unmountMentor } = render(
      <MemoryRouter initialEntries={["/mentor/dashboard"]}>
        <Navbar />
        <Routes>
          <Route path="/dashboard" element={<div>Student Dashboard</div>} />
          <Route path="/mentor/dashboard" element={<div>Mentor Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByRole("group", { name: "Experience switcher" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Learner" }));
    expect(screen.getByText("Student Dashboard")).toBeInTheDocument();
    expect(getCurrentUser().activeRole).toBe("USER");
    expect(getCurrentUser().roles).toEqual(["MENTOR"]);
    unmountMentor();

    setAuthSession(null, { id: "d-1", email: "d@example.com", roles: ["USER", "MENTOR"], activeRole: "USER" });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Navbar />
        <Routes>
          <Route path="/dashboard" element={<div>Student Dashboard</div>} />
          <Route path="/mentor/dashboard" element={<div>Mentor Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByRole("button", { name: "Become a Mentor" })).not.toBeInTheDocument();
    const mentorBtn = screen.getByRole("button", { name: "Mentor" });
    fireEvent.click(mentorBtn);

    expect(screen.getByText("Mentor Dashboard")).toBeInTheDocument();
    expect(getCurrentUser().activeRole).toBe("MENTOR");
    expect(getCurrentUser().roles).toEqual(["USER", "MENTOR"]);
  });

  it("promotes authenticated USER to USER + MENTOR via Profile and shows role switcher immediately", async () => {
    setAuthSession(null, { id: "u-1", email: "u@example.com", fullName: "Learner One", roles: ["USER"], activeRole: "USER" });
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({
        userId: "u-1",
        email: "u@example.com",
        roles: ["USER", "MENTOR"],
        roleAdded: true,
        profileCreated: true,
        profile: { mentorKey: "MNT-PROMO123", active: true },
        message: "Mentor capability activated for your account.",
      }),
    });

    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <Navbar />
        <Routes>
          <Route path="/profile" element={<Profile />} />
          <Route path="/mentor/dashboard" element={<div>Mentor Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByRole("group", { name: "Experience switcher" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Become a Mentor" }));

    expect(await screen.findByText("Mentor Dashboard")).toBeInTheDocument();
    expect(getCurrentUser().roles).toEqual(["USER", "MENTOR"]);
    expect(getCurrentUser().activeRole).toBe("MENTOR");
    expect(screen.getByRole("group", { name: "Experience switcher" })).toBeInTheDocument();
  });

  it("does not show Become a Mentor in USER navbar and routes Profile based on active experience", async () => {
    setAuthSession(null, { id: "u-1", email: "u@example.com", fullName: "Learner One", roles: ["USER"] });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Navbar />
        <Routes>
          <Route path="/dashboard" element={<div>Student Dashboard</div>} />
          <Route path="/profile" element={<div>Learner Profile Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByRole("button", { name: "Become a Mentor" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Experience switcher" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Profile" }));
    expect(screen.getByText("Learner Profile Page")).toBeInTheDocument();
    unmount();

    // In Mentor experience, Profile navigates to /mentor/profile
    setAuthSession(null, { id: "m-1", email: "m@example.com", fullName: "Mentor One", roles: ["MENTOR"] });
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ mentorKey: "MNT-PROF1234", active: true }),
    });

    render(
      <MemoryRouter initialEntries={["/mentor/dashboard"]}>
        <Navbar />
        <Routes>
          <Route path="/mentor/dashboard" element={<div>Mentor Dashboard</div>} />
          <Route path="/mentor/profile" element={<MentorProfile />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("link", { name: "Profile" }));
    expect(await screen.findByRole("heading", { name: "Mentor Profile" })).toBeInTheDocument();
    expect(await screen.findByText("MNT-PROF1234")).toBeInTheDocument();
    expect(screen.getByText("Mentor One")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
  });

  it("redirects MENTOR-only login via unified /api/auth/login to /mentor/dashboard", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        id: "m-1",
        email: "mentor@example.com",
        fullName: "Mentor Only",
        role: "MENTOR",
        roles: ["MENTOR"],
      }),
    });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/mentor/dashboard" element={<div>Mentor Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "mentor@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Login" }));

    expect(await screen.findByText("Mentor Dashboard")).toBeInTheDocument();
  });

  it("loads real MentorDashboard data from backend APIs and handles empty student list", async () => {
    global.fetch = vi.fn((url) => {
      if (String(url).endsWith("/mentor/profile")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ mentorKey: "MNT-REAL1234", active: true }),
        });
      }
      if (String(url).endsWith("/mentor/dashboard")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            totalStudents: 0,
            activeStudents: 0,
            averageIrtScore: null,
            studentsCompletedIrt: 0,
          }),
        });
      }
      if (String(url).endsWith("/mentor/students")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [],
        });
      }
      return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
    });

    render(
      <MemoryRouter>
        <MentorDashboard />
      </MemoryRouter>
    );

    expect(screen.getByText("Loading mentor dashboard...")).toBeInTheDocument();
    expect(await screen.findByText("MNT-REAL1234")).toBeInTheDocument();
    expect(localStorage.getItem("mentor_unique_key")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "My Students" }));
    expect(await screen.findByText("No Students Connected")).toBeInTheDocument();
  });
});
