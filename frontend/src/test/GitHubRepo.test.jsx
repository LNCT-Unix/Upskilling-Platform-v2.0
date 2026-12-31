import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Profile from "../components/profile/profile";
import OAuthCallback from "../components/auth/OAuthCallback";
import * as auth from "../api/auth";

function mockCsrfFetch(handler) {
  return vi.fn((url, init) => {
    if (String(url).endsWith("/auth/csrf")) {
      document.cookie = "XSRF-TOKEN=test-csrf-token; path=/";
      return Promise.resolve({ ok: true, status: 204, json: async () => null });
    }
    return handler(url, init);
  });
}

function renderProfile() {
  return render(
    <MemoryRouter initialEntries={["/profile"]}>
      <Routes>
        <Route path="/profile" element={<Profile />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("Profile GitHub repository and OAuth integration", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.cookie = "XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    vi.restoreAllMocks();
  });

  it("hides Repository and Learning Track dropdowns before GitHub connection", () => {
    renderProfile();
    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    expect(screen.getByText("Not Connected")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Connect with GitHub Auth/i })).toBeInTheDocument();
    expect(screen.queryByLabelText("Repository")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Learning Track")).not.toBeInTheDocument();
  });

  it("connects via username, validates repository URL, and saves via backend API", async () => {
    auth.setAuthSession(null, { id: "user-1", email: "user@example.com", fullName: "Test User", role: "USER" });

    global.fetch = mockCsrfFetch((url, init) => {
      if (String(url).startsWith("https://api.github.com/users/")) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ login: "octocat" }) });
      }
      if (String(url).includes("/github/repository?track=")) {
        return Promise.resolve({ ok: false, status: 404, json: async () => null });
      }
      if (String(url).endsWith("/github/repository") && init?.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: async () => ({
            id: "repo-1",
            trackSlug: "backend-development",
            repoUrl: "https://github.com/octocat/backend-project",
            owner: "octocat",
            repoName: "backend-project",
          }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    renderProfile();
    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    fireEvent.change(screen.getByLabelText(/GitHub Username or Profile URL/i), { target: { value: "octocat" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect Account" }));

    expect(await screen.findByText("Connected")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Connect with GitHub Auth/i })).not.toBeInTheDocument();

    const repoTrigger = screen.getByRole("button", { name: "Repository" });
    const trackTrigger = screen.getByRole("button", { name: "Learning Track" });

    fireEvent.click(trackTrigger);
    const trackOptions = screen.getAllByRole("option");
    expect(trackOptions).toHaveLength(1);
    expect(trackOptions[0]).toHaveTextContent("Backend");
    fireEvent.click(trackOptions[0]);
    expect(trackTrigger).toHaveTextContent("Backend");

    fireEvent.click(repoTrigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "Select Repository" }));

    const urlInput = screen.getByLabelText("GitHub Repository URL");
    const connectBtn = screen.getByRole("button", { name: "Connect Repository" });

    fireEvent.change(urlInput, { target: { value: "https://github.com/octocat" } });
    fireEvent.click(connectBtn);
    expect(await screen.findByText(/URL must point directly to a repository/i)).toBeInTheDocument();

    fireEvent.change(urlInput, { target: { value: "https://github.com/octocat/backend-project" } });
    fireEvent.click(connectBtn);

    expect(await screen.findByText("Connected octocat/backend-project for the Backend learning track.")).toBeInTheDocument();
    expect(repoTrigger).toHaveTextContent("backend-project");
    expect(screen.getByText("octocat/backend-project")).toBeInTheDocument();
  });

  it("guides Create Repository through github.com/new and connects the created repo via API", async () => {
    auth.setAuthSession(null, { id: "user-1", email: "user@example.com", fullName: "Test User", githubUsername: "octocat" });
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    global.fetch = mockCsrfFetch((url, init) => {
      if (String(url).includes("/github/repository?track=")) {
        return Promise.resolve({ ok: false, status: 404, json: async () => null });
      }
      if (String(url).endsWith("/github/repository") && init?.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: async () => ({
            id: "repo-2",
            trackSlug: "backend-development",
            repoUrl: "https://github.com/octocat/my-backend-repo",
            owner: "octocat",
            repoName: "my-backend-repo",
          }),
        });
      }
      return Promise.resolve({ ok: false, status: 404, json: async () => null });
    });

    renderProfile();
    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    fireEvent.click(screen.getByRole("button", { name: "Repository" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Create Repository" }));

    expect(screen.getByRole("dialog", { name: "Create GitHub Repository" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Repository Name"), { target: { value: "my-backend-repo" } });
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: "Backend track repo" } });
    fireEvent.click(screen.getByRole("button", { name: /Create on GitHub/i }));

    expect(openSpy).toHaveBeenCalledWith(
      "https://github.com/new?name=my-backend-repo&description=Backend+track+repo&visibility=public",
      "_blank",
      "noopener,noreferrer"
    );
    expect(screen.getByLabelText("Created Repository URL")).toHaveValue("https://github.com/octocat/my-backend-repo");

    fireEvent.click(screen.getByRole("button", { name: "Connect Repository" }));
    expect(await screen.findByText("Connected octocat/my-backend-repo for the Backend learning track.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Create GitHub Repository" })).not.toBeInTheDocument();
  });

  it("handles OAuth exchange failure and success on Profile", async () => {
    sessionStorage.setItem("github_oauth_return_to", "/profile");
    global.fetch = mockCsrfFetch(() =>
      Promise.resolve({ ok: false, status: 401, json: async () => ({ message: "GitHub OAuth failed." }) })
    );
    window.history.pushState({}, "", "/oauth2/callback?code=bad-code");

    render(
      <MemoryRouter initialEntries={["/oauth2/callback?code=bad-code"]}>
        <Routes>
          <Route path="/oauth2/callback" element={<OAuthCallback />} />
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Not Connected")).toBeInTheDocument();
      expect(screen.getByText("GitHub OAuth failed.")).toBeInTheDocument();
    });
    expect(screen.queryByLabelText("Repository")).not.toBeInTheDocument();
  });

  it("marks Connected after successful OAuth exchange response", async () => {
    sessionStorage.setItem("github_oauth_return_to", "/profile");
    global.fetch = mockCsrfFetch((url) => {
      if (String(url).includes("/github/repository?track=")) {
        return Promise.resolve({ ok: false, status: 404, json: async () => null });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ id: "user-1", email: "octocat@github.com", fullName: "The Octocat", username: "octocat", role: "USER" }),
      });
    });
    window.history.pushState({}, "", "/oauth2/callback?code=valid-code");

    render(
      <MemoryRouter initialEntries={["/oauth2/callback?code=valid-code"]}>
        <Routes>
          <Route path="/oauth2/callback" element={<OAuthCallback />} />
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Connected")).toBeInTheDocument();
      expect(screen.getByText("@octocat")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Repository" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Learning Track" })).toBeInTheDocument();
  });

  it("renders preview mode at /github/repo-preview without authentication", () => {
    render(
      <MemoryRouter initialEntries={["/github/repo-preview"]}>
        <Routes>
          <Route path="/github/repo-preview" element={<Profile repoPreview />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("GitHub Repository")).toBeInTheDocument();
    expect(screen.getByText("Not Connected (Preview Mode)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Repository" }));
    expect(screen.getByRole("menuitem", { name: "Create Repository" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Select Repository" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Learning Track" }));
    expect(screen.getByRole("option", { name: "Backend" })).toBeInTheDocument();
  });
});
