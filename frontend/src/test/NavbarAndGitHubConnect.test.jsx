import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Navbar from "../components/layout/Navbar";
import Dashboard from "../components/dashboard/Dashboard";
import Profile from "../components/profile/profile";
import * as auth from "../api/auth";

describe("Navbar and Profile GitHub integration", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("removes GitHub Connect from navbar, routes profile icon to Profile, and toggles GitHub inside Profile", () => {
    auth.setAuthSession("fake-token", {
      fullName: "Jane Doe",
      email: "jane@example.com",
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Navbar />
        <Routes>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText(/Hi,\s*Jane Doe/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Profile")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "GitHub Connect" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /GitHub/i })).not.toBeInTheDocument();

    const profileIconLink = screen.getByLabelText("Profile");
    expect(profileIconLink).toHaveAttribute("href", "/profile");

    fireEvent.click(profileIconLink);
    expect(screen.getByText("User Profile")).toBeInTheDocument();
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "GitHub Connect" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    expect(screen.getByRole("heading", { name: "GitHub Connect" })).toBeInTheDocument();
    expect(screen.getByText("Not Connected")).toBeInTheDocument();
  });

  it("verifies, connects, and disconnects a GitHub username from Profile", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ login: "octocat" }),
    });

    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <Routes>
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    expect(screen.getByText("Not Connected")).toBeInTheDocument();

    const input = screen.getByLabelText(/GitHub Username or Profile URL/i);
    fireEvent.change(input, { target: { value: "www.github.com/octocat" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect Account" }));

    expect(await screen.findByText("Connected")).toBeInTheDocument();
    expect(screen.getByText("@octocat")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Disconnect GitHub/i }));
    expect(screen.getByText("Not Connected")).toBeInTheDocument();
  });

  it("shows validation and not-found errors for empty, invalid, or nonexistent GitHub usernames", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({ message: "Not Found" }),
    });

    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <Routes>
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    const submitButton = screen.getByRole("button", { name: "Connect Account" });

    fireEvent.click(submitButton);
    expect(screen.getByText("Please enter your GitHub username.")).toBeInTheDocument();

    const input = screen.getByLabelText(/GitHub Username or Profile URL/i);
    fireEvent.change(input, { target: { value: "invalid--username" } });
    fireEvent.click(submitButton);
    expect(screen.getByText("Please enter a valid GitHub username.")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "github.com/octocat/some-repo" } });
    fireEvent.click(submitButton);
    expect(screen.getByText(/Please enter a GitHub profile URL/i)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "nonexistent-user-xyz" } });
    fireEvent.click(submitButton);
    expect(await screen.findByText(/GitHub user "nonexistent-user-xyz" was not found/i)).toBeInTheDocument();
  });
});
