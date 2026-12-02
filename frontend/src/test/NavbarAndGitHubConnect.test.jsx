import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Navbar from "../components/layout/Navbar";
import GitHubConnect from "../components/github/GitHubConnect";
import Profile from "../components/profile/profile";
import * as auth from "../api/auth";

describe("Navbar and GitHubConnect", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows GitHub Connect in navbar, removes Hi user text, and routes profile icon to Profile", () => {
    auth.setAuthSession("fake-token", {
      fullName: "Jane Doe",
      email: "jane@example.com",
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Navbar />
        <Routes>
          <Route path="/dashboard" element={<div>Dashboard Page</div>} />
          <Route path="/github-connect" element={<GitHubConnect />} />
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText(/Hi,\s*Jane Doe/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Profile")).not.toBeInTheDocument();

    const githubLink = screen.getByRole("link", { name: "GitHub Connect" });
    expect(githubLink).toHaveAttribute("href", "/github-connect");

    const profileIconLink = screen.getByLabelText("Profile");
    expect(profileIconLink).toHaveAttribute("href", "/profile");

    fireEvent.click(profileIconLink);
    expect(screen.getByText("User Profile")).toBeInTheDocument();
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();

    fireEvent.click(githubLink);
    expect(
      screen.getByRole("heading", { name: "GitHub Connect" })
    ).toBeInTheDocument();
  });

  it("allows connecting and disconnecting a GitHub username", () => {
    render(
      <MemoryRouter initialEntries={["/github-connect"]}>
        <Routes>
          <Route path="/github-connect" element={<GitHubConnect />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Not Connected")).toBeInTheDocument();

    const input = screen.getByLabelText(/GitHub Username or Profile URL/i);
    fireEvent.change(input, { target: { value: "https://github.com/octocat" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect Account" }));

    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByText("@octocat")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Disconnect GitHub/i }));
    expect(screen.getByText("Not Connected")).toBeInTheDocument();
  });

  it("shows validation errors for empty or invalid GitHub usernames", () => {
    render(
      <MemoryRouter initialEntries={["/github-connect"]}>
        <Routes>
          <Route path="/github-connect" element={<GitHubConnect />} />
        </Routes>
      </MemoryRouter>
    );

    const submitButton = screen.getByRole("button", {
      name: "Connect Account",
    });

    fireEvent.click(submitButton);
    expect(
      screen.getByText("Please enter your GitHub username.")
    ).toBeInTheDocument();

    const input = screen.getByLabelText(/GitHub Username or Profile URL/i);
    fireEvent.change(input, { target: { value: "invalid--username" } });
    fireEvent.click(submitButton);
    expect(
      screen.getByText("Please enter a valid GitHub username.")
    ).toBeInTheDocument();
  });
});
