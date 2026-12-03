import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import MilestoneAssessment from "../components/assessment/MilestoneAssessment";
import Roadmap from "../components/roadmap/roadmap";
import { toSkillSlug, matchAdaptationToStep } from "../api/revisionRoadmaps";
import * as auth from "../api/auth";

const mockQuestions = Array.from({ length: 8 }, (_, i) => ({
  questionId: `q-${i + 1}`,
  questionOrder: i + 1,
  questionText: `Question ${i + 1} text?`,
  options: { A: "Opt A", B: "Opt B", C: "Opt C", D: "Opt D" },
  selectedAnswer: null,
}));

const sampleAdaptation = {
  _id: "adapt-1",
  userId: "user-1",
  skillId: "skill-loops",
  skillSlug: "loops",
  skillName: "Loops",
  attemptId: "att-fail-1",
  score: 3,
  totalQuestions: 8,
  status: "ACTIVE",
  percentComplete: 0,
  summary:
    "You missed questions on do-while termination and nested loop break behavior.",
  topics: [
    {
      topicId: "topic-1",
      name: "Do-While Entry vs Exit Checks",
      reason: "Missed 2 questions about when the loop condition is evaluated.",
      keyPoints: ["do-while always executes the body at least once."],
      resources: [
        {
          title: "Java Do-While Guide",
          url: "https://docs.oracle.com/javase/tutorial/java/nutsandbolts/while.html",
          type: "documentation",
          platform: "Oracle Docs",
          description: "Official walkthrough of while and do-while loops.",
        },
      ],
    },
  ],
  checklist: [
    {
      itemId: "check-1",
      topicId: "topic-1",
      task: "Trace a do-while loop where the initial condition is false.",
      completed: false,
    },
    {
      itemId: "check-2",
      topicId: "topic-1",
      task: "Solve 3 nested loop break/continue exercises.",
      completed: false,
    },
  ],
};

const sampleCategories = [
  {
    id: 1,
    title: "Programming Fundamentals",
    steps: [
      {
        id: 4,
        title: "Loops",
        topics: [{ id: "4-0", name: "for / while", points: ["for", "while"] }],
      },
    ],
  },
];

describe("Dynamic Revision Roadmap Integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(auth, "getAuthToken").mockReturnValue("test-token");
    localStorage.clear();
  });

  it("maps step titles and matches adaptations reliably", () => {
    expect(toSkillSlug("Loops")).toBe("loops");
    expect(toSkillSlug("How the Internet Works")).toBe("how-internet-works");
    expect(toSkillSlug("Transactions and ACID")).toBe("transactions-acid-properties");
    expect(toSkillSlug("Docker and CI/CD")).toBe("docker-cicd");

    const matched = matchAdaptationToStep([sampleAdaptation], {
      id: 4,
      title: "Loops",
    });
    expect(matched?._id).toBe("adapt-1");
  });

  it("shows personalized revision roadmap after failing milestone, toggles checklist, and opens in /roadmap", async () => {
    let currentAdaptation = structuredClone(sampleAdaptation);

    global.fetch = vi.fn((url, opts) => {
      if (url.endsWith("/milestones/start")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            attemptId: "att-fail-1",
            skillId: "skill-loops",
            skillSlug: "loops",
            skillName: "Loops",
            attemptNumber: 1,
            totalQuestions: 8,
            status: "IN_PROGRESS",
          }),
        });
      }
      if (url.endsWith("/milestones/att-fail-1") && (!opts?.method || opts.method === "GET")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            attemptId: "att-fail-1",
            status: "IN_PROGRESS",
            totalQuestions: 8,
            questions: mockQuestions,
          }),
        });
      }
      if (url.endsWith("/milestones/att-fail-1/submit")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            attemptId: "att-fail-1",
            status: "COMPLETED",
            totalQuestions: 8,
            correctAnswers: 3,
            incorrectAnswers: 5,
            score: 3,
            passed: false,
          }),
        });
      }
      if (url.includes("/revision-roadmaps/me?skillSlug=loops")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: currentAdaptation }),
        });
      }
      if (url.endsWith("/revision-roadmaps/adapt-1/checklist") && opts?.method === "PATCH") {
        const body = JSON.parse(opts.body);
        currentAdaptation = {
          ...currentAdaptation,
          percentComplete: body.completed ? 50 : 0,
          checklist: currentAdaptation.checklist.map((item) =>
            item.itemId === body.itemId ? { ...item, completed: body.completed } : item
          ),
        };
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: currentAdaptation }),
        });
      }
      if (url.endsWith("/roadmap")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ categories: sampleCategories }),
        });
      }
      if (url.endsWith("/roadmap/progress")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ completed: [] }),
        });
      }
      if (url.endsWith("/revision-roadmaps/me")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: [currentAdaptation] }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/milestone-assessment/loops"]}>
        <Routes>
          <Route path="/milestone-assessment/:skillId" element={<MilestoneAssessment />} />
          <Route path="/roadmap" element={<Roadmap />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Question 1 text?")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "8" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit Assessment" }));

    await waitFor(() => {
      expect(screen.getByText("3 / 8")).toBeInTheDocument();
      expect(screen.getByText("Personalized Revision Plan")).toBeInTheDocument();
      expect(screen.getByText(/You missed questions on do-while termination/i)).toBeInTheDocument();
      expect(screen.getByText("1. Do-While Entry vs Exit Checks")).toBeInTheDocument();
      expect(screen.getByText("Java Do-While Guide")).toBeInTheDocument();
      expect(screen.getByText("0% complete")).toBeInTheDocument();
    });

    // Toggle checklist item
    fireEvent.click(
      screen.getByRole("button", {
        name: /Trace a do-while loop where the initial condition is false/i,
      })
    );

    await waitFor(() => {
      expect(screen.getByText("50% complete")).toBeInTheDocument();
      expect(screen.getByText("1 of 2 tasks done")).toBeInTheDocument();
    });

    // Jump straight into /roadmap focused on Loops
    fireEvent.click(screen.getByRole("button", { name: /Open in Roadmap/i }));

    await waitFor(() => {
      expect(screen.getByText("4. Loops")).toBeInTheDocument();
      expect(screen.getByText("Revision Plan · 50%")).toBeInTheDocument();
      expect(screen.getByText("Catch-up plan for Loops")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Retake Quiz/i })).toBeInTheDocument();
    });
  });

  it("falls back to POST /revision-roadmaps/milestone-failed if GET /me returns 404", async () => {
    global.fetch = vi.fn((url, opts) => {
      if (url.endsWith("/milestones/start")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            attemptId: "att-fail-2",
            skillId: "skill-loops",
            skillSlug: "loops",
            skillName: "Loops",
            attemptNumber: 1,
            totalQuestions: 8,
            status: "IN_PROGRESS",
          }),
        });
      }
      if (url.endsWith("/milestones/att-fail-2") && (!opts?.method || opts.method === "GET")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            attemptId: "att-fail-2",
            status: "IN_PROGRESS",
            totalQuestions: 8,
            questions: mockQuestions,
          }),
        });
      }
      if (url.endsWith("/milestones/att-fail-2/submit")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            attemptId: "att-fail-2",
            status: "COMPLETED",
            totalQuestions: 8,
            correctAnswers: 2,
            incorrectAnswers: 6,
            score: 2,
            passed: false,
          }),
        });
      }
      if (url.includes("/revision-roadmaps/me?skillSlug=loops")) {
        return Promise.resolve({
          ok: false,
          status: 404,
          json: async () => ({ success: false, message: "Not found" }),
        });
      }
      if (url.endsWith("/revision-roadmaps/milestone-failed") && opts?.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: async () => ({ success: true, data: sampleAdaptation }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/milestone-assessment/loops"]}>
        <Routes>
          <Route path="/milestone-assessment/:skillId" element={<MilestoneAssessment />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Question 1 text?")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "8" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit Assessment" }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/revision-roadmaps/milestone-failed"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ attemptId: "att-fail-2" }),
        })
      );
      expect(screen.getByText("Personalized Revision Plan")).toBeInTheDocument();
    });
  });

  it("renders static roadmap gracefully if revision-roadmaps endpoint is unavailable", async () => {
    global.fetch = vi.fn((url) => {
      if (url.endsWith("/roadmap")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ categories: sampleCategories }),
        });
      }
      if (url.endsWith("/roadmap/progress")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ completed: [] }),
        });
      }
      if (url.endsWith("/revision-roadmaps/me")) {
        return Promise.resolve({
          ok: false,
          status: 502,
          json: async () => ({ success: false, message: "Roadmap service unavailable" }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/roadmap"]}>
        <Routes>
          <Route path="/roadmap" element={<Roadmap />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("1. Programming Fundamentals")).toBeInTheDocument();
    });
    expect(screen.queryByText(/Personalized Revision Plans/i)).not.toBeInTheDocument();
  });
});
