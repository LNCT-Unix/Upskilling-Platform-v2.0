import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Signup from "../components/auth/Signup";
import Login from "../components/auth/Login";
import MentorLogin from "../components/mentor/login";
import VerifyEmail from "../components/auth/VerifyEmail";
import ForgotPassword from "../components/auth/ForgotPassword";
import { getCurrentUser, isAuthenticated } from "../api/auth";

describe("OTP Registration, Verification, Login, and Password Reset Flows", () => {
  beforeEach(() => {
    localStorage.clear();
    document.cookie = "XSRF-TOKEN=test-csrf; path=/";
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("redirects student signup to /verify-email without creating an auth session", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({
        id: "u-1",
        email: "student@example.com",
        fullName: "Student One",
        role: "USER",
        emailVerified: false,
        verificationRequired: true,
        message: "Verification code sent.",
      }),
    });

    render(
      <MemoryRouter initialEntries={["/signup"]}>
        <Routes>
          <Route path="/signup" element={<Signup />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Full name"), {
      target: { value: "Student One" },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter email"), {
      target: { value: "student@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter password (min 8 characters)"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));

    expect(await screen.findByRole("heading", { name: "Verify Your Email" })).toBeInTheDocument();
    expect(screen.getByDisplayValue("student@example.com")).toBeInTheDocument();
    expect(isAuthenticated()).toBe(false);
  });

  it("verifies student OTP, updates auth state, and redirects to /dashboard", async () => {
    const user = {
      id: "u-1",
      email: "student@example.com",
      fullName: "Student One",
      role: "USER",
    };
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify(user), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    render(
      <MemoryRouter
        initialEntries={[
          { pathname: "/verify-email", state: { email: "student@example.com", role: "USER" } },
        ]}
      >
        <Routes>
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/dashboard" element={<div>Student Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("6-digit code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));

    expect(await screen.findByText("Student Dashboard")).toBeInTheDocument();
    expect(isAuthenticated()).toBe(true);
    expect(getCurrentUser()).toEqual(user);
  });

  it("verifies mentor OTP, updates auth state, and redirects to /mentor/dashboard", async () => {
    const mentor = {
      id: "m-1",
      email: "mentor@example.com",
      fullName: "Mentor One",
      role: "MENTOR",
    };
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify(mentor), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    render(
      <MemoryRouter
        initialEntries={[
          { pathname: "/verify-email", state: { email: "mentor@example.com", role: "MENTOR" } },
        ]}
      >
        <Routes>
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/mentor/dashboard" element={<div>Mentor Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("6-digit code"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));

    expect(await screen.findByText("Mentor Dashboard")).toBeInTheDocument();
    expect(getCurrentUser()).toEqual(mentor);
    expect(JSON.parse(localStorage.getItem("mentor_user"))).toEqual(mentor);
  });

  it("displays invalid or expired OTP error without authenticating", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Verification code has expired. Please request a new one." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      })
    );

    render(
      <MemoryRouter
        initialEntries={[
          { pathname: "/verify-email", state: { email: "student@example.com" } },
        ]}
      >
        <Routes>
          <Route path="/verify-email" element={<VerifyEmail />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("6-digit code"), {
      target: { value: "000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));

    expect(
      await screen.findByText("Verification code has expired. Please request a new one.")
    ).toBeInTheDocument();
    expect(isAuthenticated()).toBe(false);
  });

  it("enforces 60-second resend cooldown and calls /auth/resend-verification", async () => {
    vi.useFakeTimers();
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: "If an unverified account exists for this email, a verification code has been sent.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/verify-email",
            state: { email: "student@example.com", fromRegistration: true },
          },
        ]}
      >
        <Routes>
          <Route path="/verify-email" element={<VerifyEmail />} />
        </Routes>
      </MemoryRouter>
    );

    const resendBtn = screen.getByRole("button", { name: /Resend OTP in 60s/i });
    expect(resendBtn).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });

    const activeResendBtn = screen.getByRole("button", { name: "Resend OTP" });
    expect(activeResendBtn).toBeEnabled();

    await act(async () => {
      fireEvent.click(activeResendBtn);
    });

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/auth/resend-verification",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: "student@example.com" }),
      })
    );
    expect(screen.getByRole("button", { name: /Resend OTP in 60s/i })).toBeDisabled();
  });

  it("handles unverified student login 403 by showing Verify Email action", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        message: "Email not verified. Please verify your email address before logging in.",
      }),
    });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "unverified@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Login" }));

    expect(
      await screen.findByText("Email not verified. Please verify your email address before logging in.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Verify Email" }));
    expect(await screen.findByRole("heading", { name: "Verify Your Email" })).toBeInTheDocument();
    expect(screen.getByDisplayValue("unverified@example.com")).toBeInTheDocument();
  });

  it("handles unverified mentor login 403 by showing Verify Email action", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        message: "Email not verified. Please verify your email address before logging in.",
      }),
    });

    render(
      <MemoryRouter initialEntries={["/mentor/login"]}>
        <Routes>
          <Route path="/mentor/login" element={<MentorLogin />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "mentor.unverified@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Login" }));

    fireEvent.click(await screen.findByRole("button", { name: "Verify Email" }));
    await waitFor(() => {
      expect(screen.getByDisplayValue("mentor.unverified@example.com")).toBeInTheDocument();
    });
  });

  it("handles forgot-password request, password confirmation validation, and successful reset", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: "If an eligible account exists for this email, a password reset code has been sent.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Password has been reset successfully." }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    render(
      <MemoryRouter initialEntries={["/forgot-password"]}>
        <Routes>
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/login" element={<Login />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Email address"), {
      target: { value: "user@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send Reset Code" }));

    expect(await screen.findByRole("heading", { name: "Reset Password" })).toBeInTheDocument();

    // Password mismatch validation
    fireEvent.change(screen.getByPlaceholderText("6-digit code"), {
      target: { value: "123456" },
    });
    fireEvent.change(screen.getByPlaceholderText("New password (8-72 characters)"), {
      target: { value: "NewPassword123!" },
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm new password"), {
      target: { value: "Mismatch123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reset Password" }));

    expect(await screen.findByText("Passwords do not match.")).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // Matching passwords -> submits and redirects to /login with success message
    fireEvent.change(screen.getByPlaceholderText("Confirm new password"), {
      target: { value: "NewPassword123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reset Password" }));

    expect(await screen.findByText("Password has been reset successfully.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Login" })).toBeInTheDocument();
  });
});
