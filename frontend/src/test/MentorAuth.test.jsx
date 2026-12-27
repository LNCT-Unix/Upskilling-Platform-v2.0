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

  it("renders Mentor Signup without GitHub auth, navigates to Mentor Login, and submits to /auth/mentor/register", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({
        id: "mentor-1",
        email: "mentor@example.com",
        fullName: "Ada Lovelace",
        role: "MENTOR",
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

    expect(await screen.findByText("Mentor signup successful")).toBeInTheDocument();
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

    fireEvent.click(screen.getByRole("button", { name: "Go to Mentor Login" }));
    expect(screen.getByRole("heading", { name: "Mentor Login" })).toBeInTheDocument();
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
      expect(screen.getByText("Mentor login successful")).toBeInTheDocument();
    });
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/auth/mentor/login",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
      })
    );
    expect(localStorage.getItem("user")).toBeNull();
    expect(JSON.parse(localStorage.getItem("mentor_user"))).toMatchObject({
      email: "mentor@example.com",
      role: "MENTOR",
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

  it("hides Dashboard, Take IRT Test, View Skill Graph, and Roadmap on Mentor Dashboard", () => {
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
    expect(screen.getByRole("button", { name: "Reports" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Take IRT Test" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View Skill Graph" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Roadmap" })).not.toBeInTheDocument();
  });
});
