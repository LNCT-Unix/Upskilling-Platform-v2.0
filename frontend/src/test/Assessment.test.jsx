import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Assessment from "../components/assessment/Assessment";

describe("Assessment", () => {
  beforeEach(() => {
    localStorage.setItem("token", "test-token");
  });

  it("does not mark an answer incorrect while it is being evaluated", async () => {
    let resolveAnswer;
    const answerResponse = new Promise((resolve) => {
      resolveAnswer = resolve;
    });

    global.fetch = vi.fn((url) => {
      if (url.endsWith("/tracks/backend-development/assessment/start")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            questionNumber: 1,
            totalQuestions: 2,
            question: {
              id: "question-1",
              text: "Which option is correct?",
              options: { A: "Correct answer", B: "Another answer" },
            },
          }),
        });
      }
      if (url.endsWith("/tracks/backend-development/assessment/answers")) {
        return answerResponse;
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    render(
      <MemoryRouter>
        <Assessment />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Start Test" }));
    const nextButton = await screen.findByRole("button", { name: "Next" });
    expect(nextButton).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "B. Another answer" }));

    const selectedOption = screen.getByRole("button", { name: "B. Another answer" });
    expect(selectedOption).toHaveClass("bg-purple-50");
    expect(selectedOption).not.toHaveClass("bg-rose-50");

    resolveAnswer({
      ok: true,
      status: 200,
      json: async () => ({
        correct: false,
        correctAnswer: "A",
        explanation: "Option A is correct.",
      }),
    });

    await waitFor(() => {
      expect(selectedOption).toHaveClass("bg-rose-50");
      expect(screen.getByRole("button", { name: "A. Correct answer" })).toHaveClass("bg-emerald-50");
      expect(nextButton).toBeEnabled();
    });
  });
});
