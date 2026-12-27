import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Roadmap from "../components/roadmap/roadmap";
import * as auth from "../api/auth";

describe("Roadmap", () => {
  beforeEach(() => {
    vi.spyOn(auth, "getAuthToken").mockReturnValue("test-token");
  });

  it("loads roadmap data and saves topic progress", async () => {
    global.fetch = vi.fn((url, options = {}) => {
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
                    title: "Variables and Data Types",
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
          json: async () => ({ completed: [] }),
        });
      }

      if (pathname.endsWith("/roadmap/progress/topic-1")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ completed: ["topic-1"] }),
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

    fireEvent.click(await screen.findByText("1. Programming Fundamentals"));
    fireEvent.click(screen.getByRole("button", { name: /Variables and Data Types/ }));
    fireEvent.click(screen.getByTitle("Mark as done"));

    await waitFor(() => {
      expect(screen.getByTitle("Mark as not done")).toBeInTheDocument();
    });
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/roadmap/progress/topic-1?"),
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ done: true }),
      })
    );
  });

  it("shows Take Test after completing a category and navigates to GitHubAssessment", async () => {
    global.fetch = vi.fn((url) => {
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
                    title: "Variables and Data Types",
                    skillSlug: "variables-data-types",
                    topics: [{ id: "topic-1", name: "Primitives", points: ["int"] }],
                  },
                ],
              },
            ],
          }),
        });
      }

      if (pathname.endsWith("/roadmap/progress")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ completed: ["topic-1"] }),
        });
      }

      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/roadmap"]}>
        <Routes>
          <Route path="/roadmap" element={<Roadmap />} />
          <Route
            path="/github-assessment/:skillSlug"
            element={<div>GitHub Viva Assessment Page</div>}
          />
        </Routes>
      </MemoryRouter>
    );

    // Take Test is shown on the completed category card
    expect(await screen.findByRole("button", { name: /Take Test/i })).toBeInTheDocument();

    // Open the category: Take Test should be below the steps, not inside the step
    fireEvent.click(screen.getByRole("button", { name: /1\. Programming Fundamentals/ }));
    expect(screen.getByRole("button", { name: /Take Test/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Variables and Data Types/ }));
    expect(screen.getAllByRole("button", { name: /Take Test/i })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /Take Test/i }));
    expect(await screen.findByText("GitHub Viva Assessment Page")).toBeInTheDocument();
  });
});
