import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  AlertCircle, BookOpen, Check, CheckCircle2, ChevronDown,
  ExternalLink, FolderGit2, Loader2, Plus, RefreshCw, Unlink, X,
} from "lucide-react";
import { API_BASE_URL, getBackendOrigin } from "../../api/config";
import { getCurrentUser, isAuthenticated } from "../../api/auth";

const GITHUB_STORAGE_KEY = "github_connection";
const GITHUB_USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;
const LEARNING_TRACKS = [{ label: "Backend", slug: "backend-development" }];

// TODO: Set finalized backend endpoints for listing and creating GitHub account repositories
const GITHUB_REPOS_LIST_ENDPOINT = null;
const GITHUB_REPO_CREATE_ENDPOINT = null;

const TRIGGER_CLS =
  "flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left text-sm font-medium text-slate-800 shadow-xs hover:border-violet-400 focus:border-violet-500 focus:outline-none transition-colors cursor-pointer";
const MENU_ITEM_CLS =
  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-700 transition-colors cursor-pointer";
const INPUT_CLS =
  "w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-violet-500";

function loadSavedConnection(user) {
  try {
    const raw = localStorage.getItem(GITHUB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.username) return parsed;
    }
  } catch {
    // Ignore malformed localStorage data
  }

  // TODO: Verify GitHub link status via backend endpoint once available
  if (user?.githubUsername || (user?.githubConnected && user?.username)) {
    return { username: user.githubUsername || user.username, method: "OAuth", connectedAt: null };
  }
  return null;
}

async function apiRequest(url, options, fallbackError) {
  const res = await fetch(url, { credentials: "include", ...options });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message || `${fallbackError} (${res.status}).`);
  return data;
}

function mapRepo(repo) {
  const name = repo?.name || repo?.repoName;
  if (!name) return null;
  const fullName = repo.full_name || repo.fullName || (repo.owner ? `${repo.owner}/${name}` : name);
  return { id: repo.id ?? fullName, name, fullName, htmlUrl: repo.html_url || repo.htmlUrl || repo.repoUrl || null };
}

export async function fetchGitHubRepositories() {
  if (!GITHUB_REPOS_LIST_ENDPOINT) throw new Error("GitHub repository listing API endpoint is not configured yet.");
  if (!isAuthenticated()) throw new Error("Please sign in to fetch your GitHub repositories.");

  const data = await apiRequest(GITHUB_REPOS_LIST_ENDPOINT, {}, "Failed to fetch GitHub repositories");
  const list = Array.isArray(data) ? data : data?.repositories; // TODO: Confirm response shape
  if (!Array.isArray(list)) throw new Error("Unexpected repository list response from server.");
  return list.map(mapRepo).filter(Boolean);
}

export async function createGitHubRepository({ name, description, isPrivate }) {
  if (!GITHUB_REPO_CREATE_ENDPOINT) throw new Error("GitHub repository creation API endpoint is not configured yet.");
  if (!isAuthenticated()) throw new Error("Please sign in to create a GitHub repository.");

  const data = await apiRequest(
    GITHUB_REPO_CREATE_ENDPOINT,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description, private: isPrivate }), // TODO: Confirm body fields
    },
    "Failed to create repository"
  );
  const repo = mapRepo(data);
  if (!repo) throw new Error("Repository creation response did not include repository details.");
  return repo;
}

export async function saveTrackRepository({ trackSlug, repoUrl }) {
  if (!isAuthenticated() || !trackSlug || !repoUrl) return null;
  const url = `${API_BASE_URL.replace(/\/+$/, "")}/github/repository`;
  const opts = {
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ track: trackSlug, repoUrl }),
  };

  const res = await fetch(url, { ...opts, method: "POST" });
  if (res.status === 409) return apiRequest(url, { ...opts, method: "PUT" }, "Failed to save repository");

  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message || `Failed to save repository (${res.status}).`);
  return data;
}

function GitHubIcon({ className = "h-5 w-5" }) {
  return (
    <svg className={`${className} fill-current`} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

export default function Profile({ repoPreview = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const user = getCurrentUser();

  const [showGitHub, setShowGitHub] = useState(() =>
    Boolean(location.state?.openGitHub || location.state?.githubAuthError)
  );
  const [connection, setConnection] = useState(() => loadSavedConnection(user));
  const [usernameInput, setUsernameInput] = useState("");
  const [authError, setAuthError] = useState(() => location.state?.githubAuthError || "");

  const [openMenu, setOpenMenu] = useState(null); // "repo-actions" | "repo-select" | "track" | null
  const [repos, setRepos] = useState(null);
  const [reposLoading, setReposLoading] = useState(false);
  const [reposError, setReposError] = useState("");
  const [selectedRepo, setSelectedRepo] = useState(null);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", isPrivate: false });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const dropdownsRef = useRef(null);

  useEffect(() => {
    const onOutsideClick = (e) => {
      if (dropdownsRef.current && !dropdownsRef.current.contains(e.target)) setOpenMenu(null);
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, []);

  function handleGithubOAuth() {
    setAuthError("");
    sessionStorage.setItem("github_oauth_return_to", "/profile");
    window.location.href = `${getBackendOrigin()}/oauth2/authorization/github`;
  }

  function handleConnectUsername(e) {
    e.preventDefault();
    setAuthError("");
    const trimmed = usernameInput
      .trim()
      .replace(/^https?:\/\/github\.com\//i, "")
      .replace(/^@/, "")
      .replace(/\/+$/, "");

    if (!trimmed) return setAuthError("Please enter your GitHub username.");
    if (!GITHUB_USERNAME_REGEX.test(trimmed)) return setAuthError("Please enter a valid GitHub username.");

    const next = { username: trimmed, method: "Username", connectedAt: new Date().toISOString() };
    localStorage.setItem(GITHUB_STORAGE_KEY, JSON.stringify(next));
    setConnection(next);
    setUsernameInput("");
  }

  function handleDisconnect() {
    localStorage.removeItem(GITHUB_STORAGE_KEY);
    setConnection(null);
    setAuthError("");
    setSelectedRepo(null);
    setSelectedTrack(null);
    setRepos(null);
    setFeedback(null);
  }

  async function loadRepositories() {
    setReposLoading(true);
    setReposError("");
    try {
      setRepos(await fetchGitHubRepositories());
    } catch (err) {
      setRepos(null);
      setReposError(err.message || "Unable to fetch GitHub repositories.");
    } finally {
      setReposLoading(false);
    }
  }

  async function saveSelection(repo, track) {
    if (!repo?.htmlUrl || !track?.slug || !isAuthenticated()) return;
    setSaving(true);
    setFeedback(null);
    try {
      await saveTrackRepository({ trackSlug: track.slug, repoUrl: repo.htmlUrl });
      setFeedback({ type: "success", text: `Saved ${repo.name} for the ${track.label} learning track.` });
    } catch (err) {
      setFeedback({ type: "error", text: err.message || "Could not save repository configuration." });
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateSubmit(e) {
    e.preventDefault();
    setCreateError("");
    const name = form.name.trim();
    if (!name) return setCreateError("Please enter a repository name.");

    setCreating(true);
    try {
      const created = await createGitHubRepository({
        name,
        description: form.description.trim(),
        isPrivate: form.isPrivate,
      });
      setSelectedRepo(created);
      setRepos((prev) => [created, ...(prev || [])]);
      setForm({ name: "", description: "", isPrivate: false });
      setShowModal(false);
      setFeedback({ type: "success", text: `Repository "${created.name}" created and selected.` });
      await saveSelection(created, selectedTrack);
    } catch (err) {
      setCreateError(err.message || "Failed to create GitHub repository.");
    } finally {
      setCreating(false);
    }
  }

  const isRepoOpen = openMenu === "repo-actions" || openMenu === "repo-select";
  const isTrackOpen = openMenu === "track";

  const repoSelectors = (
    <div ref={dropdownsRef} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="relative">
          <label htmlFor="repository-dropdown-trigger" className="mb-1.5 block text-sm font-medium text-slate-700">
            Repository
          </label>
          <button
            id="repository-dropdown-trigger"
            type="button"
            aria-haspopup="listbox"
            aria-expanded={isRepoOpen}
            onClick={() => setOpenMenu(isRepoOpen ? null : "repo-actions")}
            className={TRIGGER_CLS}
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <FolderGit2 className="h-4 w-4 shrink-0 text-violet-600" />
              <span className={`truncate ${selectedRepo ? "text-slate-800" : "text-slate-500"}`}>
                {selectedRepo ? selectedRepo.name : "Repository"}
              </span>
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isRepoOpen ? "rotate-180" : ""}`} />
          </button>

          {isRepoOpen && (
            <div className="absolute left-0 right-0 z-20 mt-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
              {openMenu === "repo-actions" ? (
                <div role="menu" className="space-y-1">
                  <button type="button" role="menuitem" className={MENU_ITEM_CLS} onClick={() => { setOpenMenu(null); setCreateError(""); setShowModal(true); }}>
                    <Plus className="h-4 w-4 text-violet-600" /> Create Repository
                  </button>
                  <button type="button" role="menuitem" className={MENU_ITEM_CLS} onClick={() => { setOpenMenu("repo-select"); loadRepositories(); }}>
                    <FolderGit2 className="h-4 w-4 text-violet-600" /> Select Repository
                  </button>
                </div>
              ) : (
                <div className="space-y-2 p-1.5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <button type="button" onClick={() => setOpenMenu("repo-actions")} className="text-xs font-semibold text-violet-600 hover:text-violet-700 cursor-pointer">
                      ← Back
                    </button>
                    <span className="text-xs font-semibold text-slate-500">Your GitHub Repositories</span>
                    <button type="button" onClick={loadRepositories} disabled={reposLoading} aria-label="Refresh repositories" className="text-slate-400 hover:text-violet-600 disabled:opacity-50 cursor-pointer">
                      <RefreshCw className={`h-3.5 w-3.5 ${reposLoading ? "animate-spin" : ""}`} />
                    </button>
                  </div>

                  {reposLoading && (
                    <div className="flex items-center justify-center gap-2 py-4 text-sm text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin text-violet-600" /> Loading repositories...
                    </div>
                  )}

                  {!reposLoading && reposError && (
                    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{reposError}</span>
                    </div>
                  )}

                  {!reposLoading && !reposError && repos?.length === 0 && (
                    <p className="py-3 text-center text-xs text-slate-500">
                      {connection?.username ? `No repositories found for @${connection.username}.` : "No repositories found."}
                    </p>
                  )}

                  {!reposLoading && !reposError && repos?.length > 0 && (
                    <ul role="listbox" className="max-h-52 space-y-1 overflow-y-auto">
                      {repos.map((repo) => {
                        const selected = selectedRepo?.id === repo.id;
                        return (
                          <li key={repo.id}>
                            <button
                              type="button"
                              role="option"
                              aria-selected={selected}
                              onClick={() => { setSelectedRepo(repo); setOpenMenu(null); setFeedback(null); saveSelection(repo, selectedTrack); }}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                                selected ? "bg-violet-50 font-semibold text-violet-700" : "text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              <span className="truncate">{repo.fullName || repo.name}</span>
                              {selected && <Check className="h-4 w-4 shrink-0 text-violet-600" />}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="relative">
          <label htmlFor="learning-track-dropdown-trigger" className="mb-1.5 block text-sm font-medium text-slate-700">
            Learning Track
          </label>
          <button
            id="learning-track-dropdown-trigger"
            type="button"
            aria-haspopup="listbox"
            aria-expanded={isTrackOpen}
            onClick={() => setOpenMenu(isTrackOpen ? null : "track")}
            className={TRIGGER_CLS}
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <BookOpen className="h-4 w-4 shrink-0 text-violet-600" />
              <span className={`truncate ${selectedTrack ? "text-slate-800" : "text-slate-500"}`}>
                {selectedTrack ? selectedTrack.label : "Learning Track"}
              </span>
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isTrackOpen ? "rotate-180" : ""}`} />
          </button>

          {isTrackOpen && (
            <ul role="listbox" aria-label="Learning Track" className="absolute left-0 right-0 z-20 mt-2 space-y-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
              {LEARNING_TRACKS.map((track) => {
                const selected = selectedTrack?.slug === track.slug;
                return (
                  <li key={track.slug}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => { setSelectedTrack(track); setOpenMenu(null); saveSelection(selectedRepo, track); }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                        selected ? "bg-violet-50 font-semibold text-violet-700" : "font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                      }`}
                    >
                      <span>{track.label}</span>
                      {selected && <Check className="h-4 w-4 text-violet-600" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {saving && (
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-violet-600" /> Saving repository configuration...
        </div>
      )}

      {feedback && (
        <div className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
          feedback.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700"
        }`}>
          {feedback.type === "success" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );

  const createRepoModal = showModal && (
    <div role="dialog" aria-modal="true" aria-labelledby="create-repo-modal-title" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2 id="create-repo-modal-title" className="text-lg font-bold text-slate-800">Create GitHub Repository</h2>
          <button type="button" aria-label="Close modal" onClick={() => setShowModal(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleCreateSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="new-repo-name" className="mb-1.5 block text-sm font-medium text-slate-700">Repository Name</label>
            <input id="new-repo-name" type="text" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. backend-upskilling-project" className={INPUT_CLS} />
          </div>

          <div>
            <label htmlFor="new-repo-description" className="mb-1.5 block text-sm font-medium text-slate-700">
              Description <span className="text-slate-400">(optional)</span>
            </label>
            <textarea id="new-repo-description" rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Short description for your repository" className={INPUT_CLS} />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={form.isPrivate} onChange={(e) => setForm((f) => ({ ...f, isPrivate: e.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500" />
            Make repository private
          </label>

          {createError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{createError}</span>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} disabled={creating} className="rounded-full border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={creating} className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 transition-colors cursor-pointer">
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              {creating ? "Creating..." : "Create Repository"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  if (repoPreview) {
    return (
      <div className="mx-auto max-w-2xl p-8">
        <div className="rounded-2xl bg-white p-8 shadow">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-6">
            <div>
              <h1 className="text-2xl font-bold text-slate-800">GitHub Repository</h1>
              <p className="text-sm text-slate-500">
                Local UI preview without login or GitHub authentication.
              </p>
            </div>
            <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
              Not Connected (Preview Mode)
            </span>
          </div>
          {repoSelectors}
        </div>
        {createRepoModal}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl p-8">
      <div className="rounded-2xl bg-white p-6 shadow">
        <h2 className="text-2xl font-bold text-slate-800 mb-6">User Profile</h2>

        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase">Name</p>
            <p className="text-lg font-medium text-slate-800">{user?.fullName || user?.name || "Learner"}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase">Email</p>
            <p className="text-lg font-medium text-slate-800">{user?.email || "learner@example.com"}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase">Track</p>
            <p className="text-lg font-medium text-slate-800">Backend Development</p>
          </div>
        </div>

        <div className="mt-8 flex gap-3">
          <button
            onClick={() => navigate("/roadmap")}
            className="rounded-full bg-violet-600 px-6 py-2.5 font-semibold text-white hover:bg-violet-700 cursor-pointer"
          >
            View My Roadmap
          </button>
          <button
            onClick={() => navigate("/dashboard")}
            className="rounded-full border border-slate-300 px-6 py-2.5 font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            Dashboard
          </button>
        </div>

        {/* GitHub integration section at bottom of Profile */}
        <div className="mt-6 border-t border-slate-100 pt-6">
          <button
            type="button"
            aria-expanded={showGitHub}
            onClick={() => setShowGitHub((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <GitHubIcon className="h-4 w-4" />
            GitHub
          </button>

          {showGitHub && (
            <div className="mt-6 border-t border-slate-100 pt-6">
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white">
                    <GitHubIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <h1 className="text-xl font-bold text-slate-800">GitHub Connect</h1>
                    <p className="text-sm text-slate-500">
                      Link your GitHub account to sync your developer profile and repositories.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-500">GitHub Status:</span>
                  <span
                    className={
                      connection
                        ? "inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700"
                        : "inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600"
                    }
                  >
                    {connection ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Connected
                      </>
                    ) : (
                      "Not Connected"
                    )}
                  </span>
                </div>
              </div>

              {connection ? (
                <div className="mt-6 space-y-5">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Connected Account</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-lg font-semibold text-slate-800">@{connection.username}</p>
                        {connection.connectedAt && (
                          <p className="text-xs text-slate-500">
                            Connected on {new Date(connection.connectedAt).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                      <a
                        href={`https://github.com/${connection.username}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        View Profile <ExternalLink className="h-4 w-4" />
                      </a>
                    </div>
                  </div>

                  {/* Repository & Learning Track selectors */}
                  {repoSelectors}

                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-5 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-100 transition-colors cursor-pointer"
                  >
                    <Unlink className="h-4 w-4" /> Disconnect GitHub
                  </button>
                </div>
              ) : (
                <div className="mt-6 space-y-6">
                  <button
                    type="button"
                    onClick={handleGithubOAuth}
                    className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <GitHubIcon className="h-5 w-5" /> Connect with GitHub Auth
                  </button>

                  <div className="relative flex items-center justify-center">
                    <div className="w-full border-t border-slate-200" />
                    <span className="bg-white px-3 text-xs font-medium uppercase text-slate-400">or link username</span>
                    <div className="w-full border-t border-slate-200" />
                  </div>

                  <form onSubmit={handleConnectUsername} className="space-y-3">
                    <label htmlFor="github-username" className="block text-sm font-medium text-slate-700">
                      GitHub Username or Profile URL
                    </label>
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <input
                        id="github-username"
                        type="text"
                        value={usernameInput}
                        onChange={(e) => setUsernameInput(e.target.value)}
                        placeholder="e.g. octocat or https://github.com/octocat"
                        className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-violet-500"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-violet-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 transition-colors cursor-pointer"
                      >
                        Connect Account
                      </button>
                    </div>
                    {authError && <p className="text-sm text-red-600">{authError}</p>}
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {createRepoModal}
    </div>
  );
}
