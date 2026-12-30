import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Login from "../components/auth/Login";
import OAuthCallback from "../components/auth/OAuthCallback";
import {
  getCurrentUser,
  hasRole,
  logoutSession,
  normalizeUser,
  setAuthSession,
} from "../api/auth";

describe("Frontend Authentication Consolidation (Phase 3)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("normalizes legacy user objects containing only role while preserving all fields", () => {
    const legacy = {
      id: "u-legacy",
      email: "legacy@example.com",
      fullName: "Legacy User",
      username: "legacy_u",
      role: "USER",
    };
    localStorage.setItem("user", JSON.stringify(legacy));

    const current = getCurrentUser();
    expect(current).toEqual({
      ...legacy,
      roles: ["USER"],
    });
    expect(hasRole(current, "USER")).toBe(true);
    expect(hasRole(current, "MENTOR")).toBe(false);
  });

  it("handles malformed or missing role fields defensively in normalizeUser and hasRole", () => {
    expect(normalizeUser(null)).toBeNull();
    expect(normalizeUser(["not-an-object"])).toBeNull();

    const malformed = normalizeUser({
      id: "u-1",
      email: "x@example.com",
      role: "  ",
      roles: ["user", null, "", "MENTOR", "USER"],
    });
    expect(malformed.roles).toEqual(["USER", "MENTOR"]);
    expect(hasRole(malformed, "USER")).toBe(true);
    expect(hasRole(malformed, "MENTOR")).toBe(true);
    expect(hasRole(malformed, "ADMIN")).toBe(false);
  });

  it("stores dual-role USER + MENTOR user in unified localStorage['user'] on login", async () => {
    const dualUser = {
      id: "dual-1",
      email: "dual@example.com",
      fullName: "Dual User",
      role: "USER",
      roles: ["USER", "MENTOR"],
    };

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => dualUser,
    });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<div>Student Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "dual@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Login" }));

    expect(await screen.findByText("Student Dashboard")).toBeInTheDocument();
    const stored = getCurrentUser();
    expect(stored.roles).toEqual(["USER", "MENTOR"]);
    expect(hasRole(stored, "USER")).toBe(true);
    expect(hasRole(stored, "MENTOR")).toBe(true);
    expect(localStorage.getItem("mentor_user")).toBeNull();
  });

  it("stores normalized GitHub OAuth user in unified localStorage['user'] without separate mentor state", async () => {
    const oauthUser = {
      id: "gh-1",
      email: "gh@example.com",
      fullName: "GitHub User",
      username: "ghuser",
      role: "USER",
      roles: ["USER"],
    };

    document.cookie = "XSRF-TOKEN=test-csrf-token; path=/";
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => oauthUser,
    });

    window.history.replaceState({}, "", "/oauth2/callback?code=oauth-code-123");

    render(
      <MemoryRouter initialEntries={["/oauth2/callback?code=oauth-code-123"]}>
        <Routes>
          <Route path="/oauth2/callback" element={<OAuthCallback />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Dashboard")).toBeInTheDocument();
    expect(getCurrentUser()).toEqual(oauthUser);
    expect(hasRole(getCurrentUser(), "USER")).toBe(true);
    expect(localStorage.getItem("mentor_user")).toBeNull();
  });

  it("logoutSession clears user and legacy mentor_user and mentor_unique_key", async () => {
    setAuthSession(null, { id: "u-1", email: "u@example.com", roles: ["USER", "MENTOR"] });
    localStorage.setItem("mentor_user", JSON.stringify({ id: "u-1" }));
    localStorage.setItem("mentor_unique_key", "MNT-LEGACY1");
    localStorage.setItem("github_connection", JSON.stringify({ username: "octo" }));

    global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    await logoutSession();

    await waitFor(() => {
      expect(localStorage.getItem("user")).toBeNull();
      expect(localStorage.getItem("mentor_user")).toBeNull();
      expect(localStorage.getItem("mentor_unique_key")).toBeNull();
      expect(localStorage.getItem("github_connection")).toBeNull();
    });
  });
});
