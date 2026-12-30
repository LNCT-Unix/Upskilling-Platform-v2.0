import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import GitHubAssessment from "../components/github/GithubAssessment";
import CodeVerification from "../components/coding/CodeVerification";
import CodingWorkspace from "../components/coding/CodingWorkspace";

function mockCsrfFetch(handler) {
  return vi.fn((url, init = {}) => {
    if (String(url).endsWith("/auth/csrf")) {
      document.cookie = "XSRF-TOKEN=test-csrf-token; path=/";
      return Promise.resolve({ ok: true, status: 204, json: async () => null });
    }
    return handler(url, init);
  });
}

const sampleQuestions = [
  {
    id: "q1",
    type: "coding",
    question: "Add null validation in startVerification",
    options: [],
    referencedFile: "src/app.js",
  },
  {
    id: "q2",
    type: "mcq",
    question: "Which HTTP status is returned when queued?",
    options: ["200 OK", "202 Accepted", "400 Bad Request", "404 Not Found"],
    referencedFile: "src/controller.js",
  },
  {
    id: "q3",
    type: "short_answer",
    question: "Why use timingSafeEqual?",
    options: [],
    referencedFile: "src/auth.js",
  },
];

describe("GitHub Verification frontend-to-backend API wiring", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = "XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });

  it("wires GithubAssessment start -> poll -> submit (evaluating state) -> retry same session -> pass", async () => {
    let startCalls = 0;
    let submitCalls = 0;
    let sessionPolls = 0;

    global.fetch = mockCsrfFetch((url, init) => {
      const { pathname } = new URL(url, "http://localhost");

      if (pathname.endsWith("/github/verify/start") && init.method === "POST") {
        startCalls += 1;
        return Promise.resolve({
          ok: true,
          status: 202,
          json: async () => ({
            success: true,
            requestId: "req-100",
            status: "QUEUED",
            kafkaSynced: false,
          }),
        });
      }

      if (pathname.endsWith("/github/verify/requests/req-100/status")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            requestId: "req-100",
            sessionId: "sess-100",
            status: "PENDING_QUIZ",
            kafkaSynced: true,
            attemptsUsed: 0,
            maxAttempts: 3,
            attemptsRemaining: 3,
            questions: sampleQuestions,
          }),
        });
      }

      if (pathname.endsWith("/github/verify/sess-100/submit") && init.method === "POST") {
        submitCalls += 1;
        return Promise.resolve({
          ok: true,
          status: 202,
          json: async () => ({
            success: true,
            sessionId: "sess-100",
            status: "SUBMITTED",
            kafkaSynced: false,
            evaluation: null,
          }),
        });
      }

      if (pathname.endsWith("/github/verify/sessions/sess-100/status")) {
        sessionPolls += 1;
        if (sessionPolls === 1) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              sessionId: "sess-100",
              status: "PENDING_QUIZ",
              kafkaSynced: true,
              attemptsUsed: 1,
              maxAttempts: 3,
              attemptsRemaining: 2,
              evaluation: {
                passed: false,
                score: 50,
                feedback: ["Check null handling", "Correct", "Incomplete"],
              },
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            sessionId: "sess-100",
            status: "PASSED",
            kafkaSynced: true,
            attemptsUsed: 2,
            maxAttempts: 3,
            attemptsRemaining: 1,
            evaluation: {
              passed: true,
              score: 92,
              feedback: ["Great fix", "Correct", "Clear answer"],
            },
          }),
        });
      }

      return Promise.reject(new Error(`Unexpected call: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/github-assessment/spring-boot?track=backend-development"]}>
        <Routes>
          <Route path="/github-assessment/:skillSlug" element={<GitHubAssessment />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Start Assessment" }));

    // Coding question rendered with referencedFile
    expect(await screen.findByText("Add null validation in startVerification", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText("Referenced file: src/app.js")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Write your code here..."), {
      target: { value: "if (!req.body) return res.status(400).end();" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Next Question/i }));

    // MCQ question rendered with clickable options
    expect(await screen.findByText("Which HTTP status is returned when queued?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /202 Accepted/i }));
    fireEvent.click(screen.getByRole("button", { name: /Next Question/i }));

    // Short answer question
    expect(await screen.findByText("Why use timingSafeEqual?")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Write your answer here..."), {
      target: { value: "Prevents timing side-channel attacks." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Review Answers/i }));

    // Submit -> should show Evaluating state first, never premature NOT PASSED
    fireEvent.click(screen.getByRole("button", { name: "Submit All Answers" }));
    expect(await screen.findByText("Evaluating Your Answers...")).toBeInTheDocument();
    expect(screen.queryByText("NOT PASSED")).not.toBeInTheDocument();

    // First evaluation fails with 2 attempts remaining
    expect(await screen.findByText("50%", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText("Attempt 1 of 3 (2 remaining)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try Again (2 left)" }));

    // Retries on the SAME sessionId (no second /start call)
    expect(await screen.findByText("Add null validation in startVerification")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Next Question/i }));
    fireEvent.click(screen.getByRole("button", { name: /Next Question/i }));
    fireEvent.click(screen.getByRole("button", { name: /Review Answers/i }));
    fireEvent.click(screen.getByRole("button", { name: "Submit All Answers" }));

    expect(await screen.findByText("PASSED", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText("92%")).toBeInTheDocument();
    expect(startCalls).toBe(1);
    expect(submitCalls).toBe(2);
  });

  it("wires CodeVerification with referencedFile, Evaluating badge, and same-session retry", async () => {
    let startCalls = 0;
    let pollCount = 0;

    global.fetch = mockCsrfFetch((url, init) => {
      const { pathname } = new URL(url, "http://localhost");

      if (pathname.endsWith("/github/verify/start") && init.method === "POST") {
        startCalls += 1;
        return Promise.resolve({
          ok: true,
          status: 202,
          json: async () => ({
            success: true,
            requestId: "req-cv",
            status: "QUEUED",
            kafkaSynced: false,
          }),
        });
      }
      if (pathname.endsWith("/github/verify/requests/req-cv/status")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            requestId: "req-cv",
            sessionId: "sess-cv",
            status: "PENDING_QUIZ",
            kafkaSynced: true,
            attemptsUsed: 0,
            maxAttempts: 3,
            attemptsRemaining: 3,
            questions: [sampleQuestions[1]],
          }),
        });
      }
      if (pathname.endsWith("/github/verify/sess-cv/submit") && init.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 202,
          json: async () => ({
            success: true,
            sessionId: "sess-cv",
            status: "SUBMITTED",
            kafkaSynced: false,
          }),
        });
      }
      if (pathname.endsWith("/github/verify/sessions/sess-cv/status")) {
        pollCount += 1;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            sessionId: "sess-cv",
            status: pollCount === 1 ? "PENDING_QUIZ" : "PASSED",
            kafkaSynced: true,
            attemptsUsed: pollCount,
            maxAttempts: 3,
            attemptsRemaining: 3 - pollCount,
            evaluation: {
              passed: pollCount > 1,
              score: pollCount === 1 ? 0 : 100,
              feedback: [pollCount === 1 ? "Wrong option" : "Correct"],
            },
          }),
        });
      }
      return Promise.reject(new Error(`Unexpected call: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/coding-verify/spring-boot?track=backend-development"]}>
        <Routes>
          <Route path="/coding-verify/:skillSlug" element={<CodeVerification />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Referenced file: src/controller.js", {}, { timeout: 4000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /200 OK/i }));
    fireEvent.click(screen.getByRole("button", { name: "Verify Code" }));

    expect(await screen.findByText("Evaluating...")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Try Again (2 left)" }, { timeout: 4000 })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try Again (2 left)" }));
    fireEvent.click(await screen.findByRole("button", { name: /202 Accepted/i }));
    fireEvent.click(screen.getByRole("button", { name: "Verify Code" }));

    expect(await screen.findByText("Passed", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(startCalls).toBe(1);
  });

  it("rejects non-HTTPS GitHub URLs in CodingWorkspace before calling API", async () => {
    const fetchMock = mockCsrfFetch((url) => {
      const { pathname } = new URL(url, "http://localhost");
      if (pathname.endsWith("/roadmap/questions")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [{ topicId: "t1", topicName: "REST", questionText: "Build an API." }],
        });
      }
      if (pathname.endsWith("/github/repository")) {
        return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
      }
      return Promise.reject(new Error(`Unexpected call: ${url}`));
    });
    global.fetch = fetchMock;

    render(
      <MemoryRouter initialEntries={["/coding-workspace/rest?track=backend-development"]}>
        <Routes>
          <Route path="/coding-workspace/:skillId" element={<CodingWorkspace />} />
        </Routes>
      </MemoryRouter>
    );

    const input = await screen.findByLabelText("Repository Link");
    fireEvent.change(input, { target: { value: "http://github.com/octocat/demo" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit & Verify/i }));

    expect(await screen.findByText(/https:\/\/github\.com\/owner\/repository/i)).toBeInTheDocument();
    await waitFor(() => {
      const writeCall = fetchMock.mock.calls.find(
        ([url, opts]) => String(url).includes("/github/repository") && opts?.method === "POST"
      );
      expect(writeCall).toBeUndefined();
    });
  });
});
