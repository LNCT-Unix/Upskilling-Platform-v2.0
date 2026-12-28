import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import CodingWorkspace from "../components/coding/CodingWorkspace";

describe("CodingWorkspace", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a single coding question, submits the repo, displays connected repo details, and supports going back", async () => {
    let savedRepo = {
      owner: "octocat",
      repoName: "hello-backend",
      repoUrl: "https://github.com/octocat/hello-backend",
      trackSlug: "backend-development",
      trackName: "Backend Development",
      createdAt: "2026-12-01T10:00:00Z",
      updatedAt: "2026-12-10T12:00:00Z",
    };

    const fetchMock = vi.fn((url, options = {}) => {
      const { pathname } = new URL(url, "http://localhost");

      if (pathname.endsWith("/roadmap/questions")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [
            {
              topicId: "topic-1",
              topicName: "Variables and Data Types",
              questionId: "11111111-1111-1111-1111-111111111111",
              questionText: "Write a Java program that prints the sum of two integers.",
            },
            {
              topicId: "topic-2",
              topicName: "Loops",
              questionId: "22222222-2222-2222-2222-222222222222",
              questionText: "Print numbers from 1 to 10 using a loop.",
            },
          ],
        });
      }

      if (pathname.endsWith("/github/repository") && options.method === "PUT") {
        const body = JSON.parse(options.body);
        savedRepo = {
          ...savedRepo,
          repoUrl: body.repoUrl,
          repoName: "updated-repo",
          updatedAt: "2026-12-28T12:30:00Z",
        };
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

      return Promise.reject(new Error(`Unexpected call: ${url}`));
    });

    global.fetch = fetchMock;

    render(
      <MemoryRouter initialEntries={["/coding-workspace/variables-data-types?track=backend-development"]}>
        <Routes>
          <Route path="/coding-workspace/:skillId" element={<CodingWorkspace />} />
          <Route path="/coding-verify/:skillSlug" element={<div>Verification Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    // Shows the single matching question and not the second one
    expect(
      await screen.findByText("Write a Java program that prints the sum of two integers.")
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Print numbers from 1 to 10 using a loop.")
    ).not.toBeInTheDocument();

    // Repository input is pre-filled and can be updated and submitted
    const input = await screen.findByLabelText("Repository Link");
    expect(input).toHaveValue("https://github.com/octocat/hello-backend");

    fireEvent.change(input, {
      target: { value: "https://github.com/octocat/updated-repo" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Submit & Verify/i }));

    // Shows connected repository details instead of immediately navigating away
    expect(await screen.findByText("Connected Repository Details")).toBeInTheDocument();
    expect(screen.getByText("octocat/updated-repo")).toBeInTheDocument();
    expect(screen.getByText("Backend Development")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "https://github.com/octocat/updated-repo" })).toBeInTheDocument();
    expect(screen.queryByText("Verification Page")).not.toBeInTheDocument();

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([url, opts]) => url.includes("/github/repository") && opts?.method === "PUT"
      );
      expect(putCall).toBeTruthy();
      expect(JSON.parse(putCall[1].body)).toEqual({
        track: "backend-development",
        repoUrl: "https://github.com/octocat/updated-repo",
      });
    });

    // Back button returns to the coding question page with the updated repo link
    const backButtons = screen.getAllByRole("button", { name: /Back to Coding Question/i });
    fireEvent.click(backButtons[0]);

    expect(
      await screen.findByText("Write a Java program that prints the sum of two integers.")
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Repository Link")).toHaveValue("https://github.com/octocat/updated-repo");

    // Re-submit and proceed to verification page
    fireEvent.click(screen.getByRole("button", { name: /Submit & Verify/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Proceed to Verification/i }));
    expect(await screen.findByText("Verification Page")).toBeInTheDocument();
  });
});
