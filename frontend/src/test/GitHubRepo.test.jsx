import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Profile from "../components/profile/profile";
import OAuthCallback from "../components/auth/OAuthCallback";
import * as auth from "../api/auth";

describe("Profile GitHub repository and OAuth integration", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("hides Repository and Learning Track dropdowns before GitHub connection", () => {
    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <Routes>
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    expect(screen.getByText("Not Connected")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Connect with GitHub Auth/i })).toBeInTheDocument();
    expect(screen.queryByLabelText("Repository")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Learning Track")).not.toBeInTheDocument();
  });

  it("displays Repository and Learning Track dropdowns after connection and hides auth controls", async () => {
    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <Routes>
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    fireEvent.change(screen.getByLabelText(/GitHub Username or Profile URL/i), {
      target: { value: "octocat" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Connect Account" }));

    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Connect with GitHub Auth/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/GitHub Username or Profile URL/i)).not.toBeInTheDocument();

    const repoTrigger = screen.getByRole("button", { name: "Repository" });
    const trackTrigger = screen.getByRole("button", { name: "Learning Track" });
    expect(repoTrigger).toBeInTheDocument();
    expect(trackTrigger).toBeInTheDocument();

    fireEvent.click(repoTrigger);
    expect(screen.getByRole("menuitem", { name: "Create Repository" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Select Repository" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitem", { name: "Select Repository" }));
    expect(
      await screen.findByText(/GitHub repository listing API endpoint is not configured yet/i)
    ).toBeInTheDocument();

    fireEvent.click(trackTrigger);
    const trackOptions = screen.getAllByRole("option");
    expect(trackOptions).toHaveLength(1);
    expect(trackOptions[0]).toHaveTextContent("Backend");

    fireEvent.click(trackOptions[0]);
    expect(trackTrigger).toHaveTextContent("Backend");
  });

  it("opens Create Repository modal and reports API error without faking success", async () => {
    auth.setAuthSession(null, {
      id: "user-1",
      email: "user@example.com",
      fullName: "Test User",
      githubUsername: "octocat",
    });

    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <Routes>
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    fireEvent.click(screen.getByRole("button", { name: "Repository" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Create Repository" }));

    expect(screen.getByRole("dialog", { name: "Create GitHub Repository" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Repository Name"), {
      target: { value: "my-backend-repo" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Repository" }));

    expect(
      await screen.findByText(/GitHub repository creation API endpoint is not configured yet/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Create GitHub Repository" })).toBeInTheDocument();
  });

  it("marks Connected only after successful OAuth exchange response and stays Not Connected on failure", async () => {
    sessionStorage.setItem("github_oauth_return_to", "/profile");

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ message: "GitHub OAuth failed." }),
    });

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

  it("marks Connected and renders dropdowns on Profile after a successful OAuth exchange response", async () => {
    sessionStorage.setItem("github_oauth_return_to", "/profile");

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        id: "user-1",
        email: "octocat@github.com",
        fullName: "The Octocat",
        username: "octocat",
        role: "USER",
      }),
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
    expect(screen.queryByRole("button", { name: /Connect with GitHub Auth/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Repository" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Learning Track" })).toBeInTheDocument();
  });

  it("renders GitHub Repository UI directly at /github/repo-preview without login or GitHub auth", () => {
    render(
      <MemoryRouter initialEntries={["/github/repo-preview"]}>
        <Routes>
          <Route path="/github/repo-preview" element={<Profile repoPreview />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("GitHub Repository")).toBeInTheDocument();
    expect(screen.getByText("Not Connected (Preview Mode)")).toBeInTheDocument();

    const repoTrigger = screen.getByRole("button", { name: "Repository" });
    const trackTrigger = screen.getByRole("button", { name: "Learning Track" });
    expect(repoTrigger).toBeInTheDocument();
    expect(trackTrigger).toBeInTheDocument();

    fireEvent.click(repoTrigger);
    expect(screen.getByRole("menuitem", { name: "Create Repository" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Select Repository" })).toBeInTheDocument();

    fireEvent.click(trackTrigger);
    expect(screen.getByRole("option", { name: "Backend" })).toBeInTheDocument();
  });
});
