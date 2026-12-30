import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Landing from "../components/landing/Landing";
import AppLayout from "../components/layout/AppLayout";
import MentorDashboard from "../components/mentor/MentorDashboard";
import MentorLogin from "../components/mentor/login";
import MentorSignup from "../components/mentor/signup";

describe("Mentor Authentication & Landing Navigation", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("replaces Sign In with Mentor Sign Up on Landing and keeps student Sign Up working", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/mentor/signup" element={<MentorSignup />} />
          <Route path="/signup" element={<div>Student Signup Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    const header = screen.getByRole("banner");
    expect(header).not.toHaveTextContent("Sign In");

    const mentorSignUpBtn = screen.getByRole("button", { name: "Mentor Sign Up" });
    expect(mentorSignUpBtn).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Get started \/ Sign Up/i })).toBeInTheDocument();

    fireEvent.click(mentorSignUpBtn);
    expect(screen.getByRole("heading", { name: "Create Your Mentor Account" })).toBeInTheDocument();
  });

  it("renders Mentor Signup without GitHub auth, submits to /auth/mentor/register, and redirects to /verify-email", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({
        id: "mentor-1",
        email: "mentor@example.com",
        fullName: "Ada Lovelace",
        role: "MENTOR",
        emailVerified: false,
        verificationRequired: true,
        message: "Verification code sent",
      }),
    });

    render(
      <MemoryRouter initialEntries={["/mentor/signup"]}>
        <Routes>
          <Route path="/mentor/signup" element={<MentorSignup />} />
          <Route path="/verify-email" element={<div>Verify Email Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "Create Your Mentor Account" })).toBeInTheDocument();
    expect(screen.queryByText(/Continue with GitHub/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Full name"), {
      target: { value: "Ada Lovelace" },
    });
    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "mentor@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password (min 8 characters)"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));

    expect(await screen.findByText("Verify Email Page")).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/auth/mentor/register",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Ada Lovelace",
          email: "mentor@example.com",
          password: "Password123!",
        }),
      })
    );
  });

  it("navigates between Mentor Login and Mentor Signup and submits to /auth/mentor/login without GitHub auth", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        id: "mentor-1",
        email: "mentor@example.com",
        fullName: "Ada Lovelace",
        role: "MENTOR",
      }),
    });

    render(
      <MemoryRouter initialEntries={["/mentor/login"]}>
        <Routes>
          <Route path="/mentor/login" element={<MentorLogin />} />
          <Route path="/mentor/dashboard" element={<div>Mentor Dashboard Target</div>} />
          <Route path="/mentor/signup" element={<MentorSignup />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "Mentor Login" })).toBeInTheDocument();
    expect(screen.queryByText(/Continue with GitHub/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign up as a Mentor" })).toHaveAttribute(
      "href",
      "/mentor/signup"
    );

    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "mentor@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Login" }));

    await waitFor(() => {
      expect(screen.getByText("Mentor Dashboard Target")).toBeInTheDocument();
    });
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/auth/mentor/login",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
      })
    );
    expect(localStorage.getItem("mentor_user")).toBeNull();
    expect(JSON.parse(localStorage.getItem("user"))).toMatchObject({
      email: "mentor@example.com",
      role: "MENTOR",
      activeRole: "MENTOR",
      roles: ["MENTOR"],
    });

    // Verify link navigation to Mentor Signup
    render(
      <MemoryRouter initialEntries={["/mentor/login"]}>
        <Routes>
          <Route path="/mentor/login" element={<MentorLogin />} />
          <Route path="/mentor/signup" element={<MentorSignup />} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole("link", { name: "Sign up as a Mentor" }));
    expect(screen.getByRole("heading", { name: "Create Your Mentor Account" })).toBeInTheDocument();
  });

  it("hides Dashboard, Take IRT Test, View Skill Graph, and Roadmap on Mentor Dashboard", async () => {
    global.fetch = vi.fn((url) => {
      if (String(url).endsWith("/mentor/profile")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ mentorKey: "MNT-TEST0001", active: true }),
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
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      }
      return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
    });

    render(
      <MemoryRouter initialEntries={["/mentor/dashboard"]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/mentor/dashboard" element={<MentorDashboard />} />
            <Route path="/dashboard" element={<div>Student Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "Mentor Dashboard" })).toBeInTheDocument();
    expect(await screen.findByText("MNT-TEST0001")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reports" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Take IRT Test" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View Skill Graph" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Roadmap" })).not.toBeInTheDocument();
  });

  it("redirects existing verified user adding MENTOR role directly to /mentor/login with prefilled email", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({
        id: "user-1",
        email: "existing@example.com",
        fullName: "Existing User",
        role: "MENTOR",
        emailVerified: true,
        verificationRequired: false,
        message: "Mentor role added to your existing account. You can now log in as a mentor.",
      }),
    });

    render(
      <MemoryRouter initialEntries={["/mentor/signup"]}>
        <Routes>
          <Route path="/mentor/signup" element={<MentorSignup />} />
          <Route path="/mentor/login" element={<MentorLogin />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Full name"), {
      target: { value: "Existing User" },
    });
    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "existing@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password (min 8 characters)"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));

    expect(await screen.findByRole("heading", { name: "Mentor Login" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Email address")).toHaveValue("existing@example.com");
    expect(
      screen.getByText("Mentor role added to your existing account. You can now log in as a mentor.")
    ).toBeInTheDocument();
  });

  it("displays user-friendly field and alert errors for wrong password, duplicate mentor, and 503", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({
          message:
            "Incorrect password for the existing account with this email. Enter your existing account password to add the mentor role.",
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({
          message: "An account with this email is already registered as a mentor. Please log in instead.",
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({
          message: "Failed to send verification email. Please try again later.",
        }),
      });

    render(
      <MemoryRouter initialEntries={["/mentor/signup"]}>
        <Routes>
          <Route path="/mentor/signup" element={<MentorSignup />} />
          <Route path="/mentor/login" element={<div>Mentor Login Target</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Full name"), { target: { value: "Ada Lovelace" } });
    fireEvent.change(screen.getByPlaceholderText("Email address"), { target: { value: "ada@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("Password (min 8 characters)"), { target: { value: "Password123!" } });

    // 401 wrong password for existing USER account
    fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Incorrect password/i);
    expect(screen.getByText("Password does not match your existing account.")).toBeInTheDocument();

    // 409 duplicate mentor registration shows login link
    fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/already registered as a mentor/i);
    expect(screen.getByRole("link", { name: "Go to Mentor Login" })).toBeInTheDocument();

    // 503 email delivery failure shows friendly message
    fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not send the verification email right now. Please try again in a moment."
    );
  });
});
