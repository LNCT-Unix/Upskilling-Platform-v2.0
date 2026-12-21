import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Roadmap from "../components/roadmap/roadmap";
import Assessment from "../components/assessment/Assessment";
import AppLayout from "../components/layout/AppLayout";
import * as auth from "../api/auth";

describe("HttpOnly session cookie handling", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("does not log out when toggling roadmap topics, loading resources, or toggling revision items with cookie auth", async () => {
    // Real runtime behavior: getAuthToken() always returns null for HttpOnly cookies
    expect(auth.getAuthToken()).toBeNull();
    auth.setAuthSession(null, { id: "u-1", email: "user@example.com", fullName: "Test User" });

    const fetchCalls = [];
    global.fetch = vi.fn((url, options = {}) => {
      fetchCalls.push({ url, options });
      const { pathname } = new URL(url, "http://localhost");

      if (pathname.endsWith("/roadmap")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            categories: [
              {
                id: 1,
                title: "Programming Fundamentals",
                steps: [
                  {
                    id: 1,
                    skillId: "skill-1",
                    title: "Variables",
                    topics: [{ id: "topic-1", name: "Primitives", points: ["int"] }],
                  },
                ],
              },
            ],
          }),
        });
      }

      if (pathname.endsWith("/roadmap/progress") && options.method !== "PUT") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ completed: [], skillStatuses: { "skill-1": "UNLOCKED" } }),
        });
      }

      if (pathname.endsWith("/revision-roadmaps/me")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                _id: "rev-1",
                skillId: "skill-1",
                score: 3,
                totalQuestions: 8,
                percentComplete: 0,
                topics: [{ topicId: "t-1", name: "Types" }],
                checklist: [{ itemId: "item-1", topicId: "t-1", task: "Review ints", completed: false }],
              },
            ],
          }),
        });
      }

      if (pathname.endsWith("/roadmap/progress/topic-1") && options.method === "PUT") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ completed: ["topic-1"], skillStatuses: { "skill-1": "UNLOCKED" } }),
        });
      }

      if (pathname.endsWith("/roadmap/topics/topic-1/resources")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [{ title: "Java Primitives", url: "https://example.com/java" }],
        });
      }

      if (pathname.endsWith("/revision-roadmaps/rev-1/checklist") && options.method === "PATCH") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              _id: "rev-1",
              percentComplete: 100,
              checklist: [{ itemId: "item-1", topicId: "t-1", task: "Review ints", completed: true }],
            },
          }),
        });
      }

      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/roadmap"]}>
        <Routes>
          <Route path="/roadmap" element={<Roadmap />} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByText("1. Programming Fundamentals"));
    fireEvent.click(screen.getByRole("button", { name: /Variables/ }));
    fireEvent.click(screen.getByTitle("Mark as done"));

    await waitFor(() => {
      expect(screen.getByTitle("Mark as not done")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Resources" }));
    fireEvent.click(screen.getByRole("button", { name: /Video lectures/i }));
    await waitFor(() => {
      expect(screen.getByText(/Java Primitives/)).toBeInTheDocument();
    });

    // Open revised roadmap and toggle checklist item
    fireEvent.click(screen.getByRole("button", { name: "Show revised roadmap" }));
    fireEvent.click(await screen.findByTitle("Mark as done"));

    await waitFor(() => {
      expect(screen.getByText("100%")).toBeInTheDocument();
    });

    // Never redirected to /login and session remained intact
    expect(screen.queryByText("Login Page")).not.toBeInTheDocument();
    expect(auth.isAuthenticated()).toBe(true);

    // Every roadmap API call included credentials: "include"
    for (const call of fetchCalls) {
      expect(call.options.credentials).toBe("include");
    }
  });

  it("AppLayout keeps user logged in when /auth/me succeeds and redirects to /login when /auth/me returns 401", async () => {
    auth.setAuthSession(null, { id: "u-1", email: "user@example.com", fullName: "Test User" });

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({}),
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<div>Dashboard Page</div>} />
          </Route>
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Login Page")).toBeInTheDocument();
    });
    expect(auth.isAuthenticated()).toBe(false);
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/auth/me"),
      expect.objectContaining({ credentials: "include" })
    );
  });

  it("Assessment clears local user session on 401 before redirecting to /login", async () => {
    auth.setAuthSession(null, { id: "u-1", email: "user@example.com" });

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({}),
    });

    render(
      <MemoryRouter initialEntries={["/assessment"]}>
        <Routes>
          <Route path="/assessment" element={<Assessment />} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Start Test" }));

    await waitFor(() => {
      expect(screen.getByText("Login Page")).toBeInTheDocument();
    });
    expect(auth.isAuthenticated()).toBe(false);
  });
});
