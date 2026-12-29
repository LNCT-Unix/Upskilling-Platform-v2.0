import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import MajorProject from "../components/majorproject/MajorProject";

describe("MajorProject", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("shows locked state when not all categories are completed", async () => {
    global.fetch = vi.fn((url) => {
      const { pathname } = new URL(url, "http://localhost");
      if (pathname.endsWith("/roadmap")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            categories: [
              { id: 1, title: "Fundamentals", steps: [{ id: 1, skillId: "s1", topics: [] }] },
              { id: 2, title: "Spring Boot", steps: [{ id: 2, skillId: "s2", topics: [] }] },
            ],
          }),
        });
      }
      if (pathname.endsWith("/roadmap/progress")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            completed: [],
            skillStatuses: { s1: "MASTERED", s2: "LOCKED" },
          }),
        });
      }
      return Promise.reject(new Error(`Unexpected call: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/major-project?track=backend-development"]}>
        <Routes>
          <Route path="/major-project" element={<MajorProject />} />
          <Route path="/roadmap" element={<div>Roadmap Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Major Project is Locked")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 categories completed")).toBeInTheDocument();
  });

  it("loads the backend question, submits the repo, and displays backend verification result", async () => {
    let savedRepo = {
      id: "repo-1",
      trackId: "10000000-0000-0000-0000-000000000001",
      trackSlug: "backend-development",
      repoUrl: "https://github.com/octocat/major-project",
      owner: "octocat",
      repoName: "major-project",
    };

    const fetchMock = vi.fn((url, options = {}) => {
      const parsed = new URL(url, "http://localhost");
      const { pathname } = parsed;

      if (pathname.endsWith("/roadmap")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            categories: [
              { id: 1, title: "Fundamentals", steps: [{ id: 1, skillId: "s1", topics: [] }] },
              { id: 2, title: "Spring Boot", steps: [{ id: 2, skillId: "s2", topics: [] }] },
            ],
          }),
        });
      }

      if (pathname.endsWith("/roadmap/progress")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            completed: [],
            skillStatuses: { s1: "MASTERED", s2: "MASTERED" },
          }),
        });
      }

      if (pathname.endsWith("/major-projects/random")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            message: "Random major project question fetched successfully",
            data: {
              id: "90000000-0000-0000-0000-000000000001",
              trackId: "10000000-0000-0000-0000-000000000001",
              questionNumber: 1,
              title: "Library Management System",
              questionText: "Design and build a Spring Boot and PostgreSQL REST API.",
              requirements: [
                "Use Flyway migrations and JPA relationships.",
                "Add JWT auth and role-based access control.",
              ],
            },
          }),
        });
      }

      if (pathname.endsWith("/github/repository") && options.method === "PUT") {
        const body = JSON.parse(options.body);
        savedRepo = { ...savedRepo, repoUrl: body.repoUrl };
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => savedRepo,
        });
      }

      if (pathname.endsWith("/github/repository")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => savedRepo,
        });
      }

      if (pathname.endsWith("/github/verify/start") && options.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 202,
          json: async () => ({
            success: true,
            requestId: "req-1",
            sessionId: "sess-1",
            status: "PASSED",
            kafkaSynced: true,
            repositoryFullName: "octocat/major-project",
            branch: "main",
            verification: {
              passedCodeCheck: true,
              confidence: 0.92,
              summary: "All major requirements detected.",
              detectedConcepts: ["Spring Boot", "JWT", "JPA"],
            },
            evaluation: {
              passed: true,
              score: 94,
              feedback: ["Great database normalization and security setup."],
            },
          }),
        });
      }

      return Promise.reject(new Error(`Unexpected call: ${url}`));
    });

    global.fetch = fetchMock;

    render(
      <MemoryRouter initialEntries={["/major-project?track=backend-development"]}>
        <Routes>
          <Route path="/major-project" element={<MajorProject />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Library Management System")).toBeInTheDocument();
    expect(
      screen.getByText("Design and build a Spring Boot and PostgreSQL REST API.")
    ).toBeInTheDocument();
    expect(screen.getByText("Use Flyway migrations and JPA relationships.")).toBeInTheDocument();

    const input = await screen.findByLabelText("GitHub Repository URL");
    expect(input).toHaveValue("https://github.com/octocat/major-project");

    fireEvent.click(screen.getByRole("button", { name: /Submit & Verify/i }));

    expect(await screen.findByText("Verification Result")).toBeInTheDocument();
    expect(screen.getByText("PASSED")).toBeInTheDocument();
    expect(screen.getByText("Project Verified!")).toBeInTheDocument();
    expect(screen.getByText("94%")).toBeInTheDocument();
    expect(screen.getByText("All major requirements detected.")).toBeInTheDocument();
    expect(screen.getByText("Great database normalization and security setup.")).toBeInTheDocument();

    await waitFor(() => {
      const startCall = fetchMock.mock.calls.find(([url]) =>
        url.includes("/github/verify/start")
      );
      expect(startCall).toBeTruthy();
      const body = JSON.parse(startCall[1].body);
      expect(body.repoUrl).toBe("https://github.com/octocat/major-project");
      expect(body.topicOrMilestone).toBe("Library Management System");
    });
  });
});
