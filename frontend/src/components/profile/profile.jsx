import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  AlertCircle, BookOpen, Check, CheckCircle2, ChevronDown,
  ExternalLink, FolderGit2, Loader2, Plus, Unlink, X,
} from "lucide-react";
import { API_BASE_URL, getBackendOrigin } from "../../api/config";
import { apiFetch, getCurrentUser, hasRole, isAuthenticated, setAuthSession } from "../../api/auth";

const GITHUB_STORAGE_KEY = "github_connection";
const USERNAME_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;
const REPO_NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;
const TRACKS = [{ label: "Backend", slug: "backend-development" }];

const TRIGGER_CLS =
  "flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left text-sm font-medium text-slate-800 shadow-xs hover:border-violet-400 focus:border-violet-500 focus:outline-none transition-colors cursor-pointer";
const MENU_ITEM_CLS =
  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-700 transition-colors cursor-pointer";
const INPUT_CLS =
  "w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-violet-500";

function loadSavedConnection(user) {
  try {
    const parsed = JSON.parse(localStorage.getItem(GITHUB_STORAGE_KEY) || "null");
    if (parsed?.username) return parsed;
  } catch {
    // Ignore malformed storage
  }
  if (user?.githubUsername || (user?.githubConnected && user?.username)) {
    return { username: user.githubUsername || user.username, method: "OAuth", connectedAt: null };
  }
  return null;
}

function parseGitHubUsername(rawInput) {
  const trimmed = rawInput.trim();
  if (!trimmed) return { error: "Please enter your GitHub username." };

  let candidate = trimmed.replace(/^@/, "");
  if (/^(?:https?:\/\/)?(?:www\.)?github\.com\//i.test(candidate)) {
    const withProtocol = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
    try {
      const url = new URL(withProtocol);
      const host = url.hostname.toLowerCase();
      if ((host !== "github.com" && host !== "www.github.com") || url.port || url.username || url.search || url.hash) {
        return { error: "Please enter a valid GitHub username." };
      }
      const parts = url.pathname.replace(/^\/+|\/+$/g, "").split("/");
      if (parts.length !== 1 || !parts[0]) {
        return { error: "Please enter a GitHub profile URL (e.g. https://github.com/username)." };
      }
      candidate = parts[0];
    } catch {
      return { error: "Please enter a valid GitHub username." };
    }
  } else {
    candidate = candidate.replace(/\/+$/, "");
  }

  if (!USERNAME_RE.test(candidate)) {
    return { error: "Please enter a valid GitHub username." };
  }
  return { username: candidate };
}

function buildGitHubNewRepoUrl({ name, description, isPrivate }) {
  const params = new URLSearchParams();
  params.set("name", name.trim());
  if (description?.trim()) params.set("description", description.trim());
  params.set("visibility", isPrivate ? "private" : "public");
  return `https://github.com/new?${params.toString()}`;
}

function validateRepoUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { error: "Please enter a GitHub repository URL." };
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || (host !== "github.com" && host !== "www.github.com") || url.port || url.username || url.search || url.hash) {
      return { error: "URL must be in the format https://github.com/username/repository-name." };
    }
    const parts = url.pathname.replace(/^\/+|\/+$/g, "").split("/");
    if (parts.length !== 2) return { error: "URL must point directly to a repository: https://github.com/username/repository-name." };

    const [owner, rawRepo] = parts;
    const repoName = rawRepo.replace(/\.git$/i, "");
    if (!USERNAME_RE.test(owner) || !repoName || repoName === "." || repoName === ".." || !/^[A-Za-z0-9._-]{1,100}$/.test(repoName)) {
      return { error: "Invalid GitHub repository owner or repository name." };
    }
    return { url: `https://github.com/${owner}/${repoName}` };
  } catch {
    return { error: "Please enter a valid GitHub repository URL (e.g. https://github.com/username/repository-name)." };
  }
}

function mapRepoDto(dto) {
  const name = dto?.repoName || dto?.name;
  if (!name) return null;
  const fullName = dto.full_name || dto.fullName || (dto.owner ? `${dto.owner}/${name}` : name);
  return { id: dto.id ?? dto.repoUrl ?? fullName, name, fullName, htmlUrl: dto.repoUrl || dto.html_url || dto.htmlUrl || null };
}

async function saveTrackRepo(trackSlug, repoUrl) {
  if (!isAuthenticated()) throw new Error("Please log in to connect a repository.");
  const url = `${API_BASE_URL.replace(/\/+$/, "")}/github/repository`;
  const opts = { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ track: trackSlug, repoUrl }) };

  const res = await apiFetch(url, { ...opts, method: "POST" });
  if (res.status === 409) {
    const putRes = await apiFetch(url, { ...opts, method: "PUT" });
    const putData = await putRes.json().catch(() => null);
    if (!putRes.ok) throw new Error(putData?.message || `Failed to connect repository (${putRes.status}).`);
    return putData;
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message || `Failed to connect repository (${res.status}).`);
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

function MentorActivationSection({ user, navigate }) {
  const [activating, setActivating] = useState(false);
  const [error, setError] = useState("");
  const [activated, setActivated] = useState(false);

  if (!user || hasRole(user, "MENTOR")) {
    return null;
  }

  async function handleActivateMentor() {
    if (activating) return;
    setError("");
    setActivating(true);
    try {
      const res = await apiFetch(`${API_BASE_URL}/mentor/onboard`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || "Unable to activate mentor access right now.");
        return;
      }

      const nextRoles = Array.isArray(data.roles) && data.roles.length > 0
        ? data.roles
        : [...(user.roles || ["USER"]), "MENTOR"];

      setAuthSession(null, {
        ...user,
        roles: nextRoles,
        activeRole: "MENTOR",
      });
      setActivated(true);
      navigate("/mentor/dashboard");
    } catch {
      setError("Unable to reach the server. Please try again.");
    } finally {
      setActivating(false);
    }
  }

  return (
    <div className="mt-6 border-t border-slate-100 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-violet-100 bg-violet-50/50 p-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">Become a Mentor</h3>
          <p className="text-xs text-slate-500">
            Activate mentor access on your existing account to manage students and tracks.
          </p>
        </div>
        <button
          type="button"
          onClick={handleActivateMentor}
          disabled={activating || activated}
          className="rounded-full bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {activating ? "Activating..." : "Become a Mentor"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

export default function Profile({ repoPreview = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const user = getCurrentUser();

  const [showGitHub, setShowGitHub] = useState(() => Boolean(location.state?.openGitHub || location.state?.githubAuthError));
  const [connection, setConnection] = useState(() => loadSavedConnection(user));
  const [usernameInput, setUsernameInput] = useState("");
  const [connectingUsername, setConnectingUsername] = useState(false);
  const [authError, setAuthError] = useState(() => location.state?.githubAuthError || "");

  const [openMenu, setOpenMenu] = useState(null);
  const [showUrlForm, setShowUrlForm] = useState(false);
  const [repoUrl, setRepoUrl] = useState("");
  const [repoUrlError, setRepoUrlError] = useState("");
  const [selectedRepo, setSelectedRepo] = useState(null);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", isPrivate: false });
  const [createStep, setCreateStep] = useState("details");
  const [pendingRepoUrl, setPendingRepoUrl] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const dropdownsRef = useRef(null);

  useEffect(() => {
    const closeMenus = (e) => {
      if (dropdownsRef.current && !dropdownsRef.current.contains(e.target)) setOpenMenu(null);
    };
    document.addEventListener("mousedown", closeMenus);
    return () => document.removeEventListener("mousedown", closeMenus);
  }, []);

  useEffect(() => {
    if (repoPreview || !connection || !isAuthenticated()) return;
    let active = true;
    const track = TRACKS[0];
    apiFetch(`${API_BASE_URL.replace(/\/+$/, "")}/github/repository?track=${encodeURIComponent(track.slug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((saved) => {
        const mapped = mapRepoDto(saved);
        if (active && mapped) {
          setSelectedRepo(mapped);
          setSelectedTrack((prev) => prev || track);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [connection, repoPreview]);

  function handleGithubOAuth() {
    setAuthError("");
    sessionStorage.setItem("github_oauth_return_to", "/profile");
    window.location.href = `${getBackendOrigin()}/oauth2/authorization/github`;
  }

  async function handleConnectUsername(e) {
    e.preventDefault();
    if (connectingUsername) return;
    setAuthError("");
    const parsed = parseGitHubUsername(usernameInput);
    if (parsed.error) return setAuthError(parsed.error);

    setConnectingUsername(true);
    try {
      const res = await fetch(`https://api.github.com/users/${encodeURIComponent(parsed.username)}`, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (res.status === 404) {
        return setAuthError(`GitHub user "${parsed.username}" was not found. Please check the username and try again.`);
      }
      if (res.status === 403 || res.status === 429) {
        return setAuthError("GitHub API rate limit reached. Please try again in a moment.");
      }
      if (!res.ok) {
        return setAuthError(`Could not verify GitHub username (${res.status}). Please try again.`);
      }

      const data = await res.json().catch(() => null);
      const resolvedUsername = data?.login || parsed.username;
      const next = { username: resolvedUsername, method: "Username", connectedAt: new Date().toISOString() };
      localStorage.setItem(GITHUB_STORAGE_KEY, JSON.stringify(next));
      setConnection(next);
      setUsernameInput("");
    } catch {
      setAuthError("Unable to reach GitHub to verify this username. Please check your connection and try again.");
    } finally {
      setConnectingUsername(false);
    }
  }

  function handleDisconnect() {
    localStorage.removeItem(GITHUB_STORAGE_KEY);
    setConnection(null);
    setAuthError("");
    setSelectedRepo(null);
    setSelectedTrack(null);
    setShowUrlForm(false);
    setRepoUrl("");
    setRepoUrlError("");
    setFeedback(null);
  }

  async function saveRepoForTrack(urlToSave, track, fromUrlForm = false) {
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveTrackRepo(track.slug, urlToSave);
      const mapped = mapRepoDto(saved);
      if (!mapped) throw new Error("Unexpected response from repository API.");
      setSelectedRepo(mapped);
      setSelectedTrack(track);
      if (fromUrlForm) {
        setShowUrlForm(false);
        setRepoUrl("");
      }
      setFeedback({ type: "success", text: `Connected ${mapped.fullName} for the ${track.label} learning track.` });
    } catch (err) {
      if (fromUrlForm) setRepoUrlError(err.message || "Failed to connect repository.");
      else setFeedback({ type: "error", text: err.message || "Could not save repository configuration." });
    } finally {
      setSaving(false);
    }
  }

  async function handleConnectRepoSubmit(e) {
    e.preventDefault();
    setRepoUrlError("");
    const check = validateRepoUrl(repoUrl);
    if (check.error) return setRepoUrlError(check.error);
    await saveRepoForTrack(check.url, selectedTrack || TRACKS[0], true);
  }

  function resetCreateModal() {
    setCreateError("");
    setCreateStep("details");
    setPendingRepoUrl("");
    setForm({ name: "", description: "", isPrivate: false });
  }

  function closeCreateModal() {
    setShowModal(false);
    resetCreateModal();
  }

  function handleOpenCreateOnGitHub() {
    setCreateError("");
    const name = form.name.trim();
    if (!name) return setCreateError("Please enter a repository name.");
    if (name === "." || name === ".." || !REPO_NAME_RE.test(name)) {
      return setCreateError("Repository name can only contain letters, numbers, hyphens, underscores, and dots.");
    }

    const newRepoUrl = buildGitHubNewRepoUrl({ name, description: form.description, isPrivate: form.isPrivate });
    const owner = connection?.username || "";
    setPendingRepoUrl(owner ? `https://github.com/${owner}/${name}` : "");
    setCreateStep("confirm");
    window.open(newRepoUrl, "_blank", "noopener,noreferrer");
  }

  async function handleCreateSubmit(e) {
    e.preventDefault();
    if (createStep === "details") {
      handleOpenCreateOnGitHub();
      return;
    }

    setCreateError("");
    const check = validateRepoUrl(pendingRepoUrl);
    if (check.error) return setCreateError(check.error);

    const track = selectedTrack || TRACKS[0];
    if (repoPreview) {
      const parts = new URL(check.url).pathname.replace(/^\/+|\/+$/g, "").split("/");
      const [owner, repoName] = parts;
      setSelectedRepo({ id: check.url, name: repoName, fullName: `${owner}/${repoName}`, htmlUrl: check.url });
      setSelectedTrack(track);
      setFeedback({ type: "success", text: `Preview: connected ${owner}/${repoName} for the ${track.label} learning track.` });
      closeCreateModal();
      return;
    }

    if (!isAuthenticated()) {
      return setCreateError("Please sign in to connect the created repository.");
    }

    setCreating(true);
    try {
      const saved = await saveTrackRepo(track.slug, check.url);
      const mapped = mapRepoDto(saved);
      if (!mapped) throw new Error("Unexpected response from repository API.");
      setSelectedRepo(mapped);
      setSelectedTrack(track);
      setFeedback({ type: "success", text: `Connected ${mapped.fullName} for the ${track.label} learning track.` });
      closeCreateModal();
    } catch (err) {
      setCreateError(err.message || "Failed to connect created repository.");
    } finally {
      setCreating(false);
    }
  }

  const isRepoOpen = openMenu === "repo";
  const isTrackOpen = openMenu === "track";

  const repoSelectors = (
    <div ref={dropdownsRef} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="relative">
          <label htmlFor="repository-dropdown-trigger" className="mb-1.5 block text-sm font-medium text-slate-700">Repository</label>
          <button id="repository-dropdown-trigger" type="button" aria-haspopup="listbox" aria-expanded={isRepoOpen} onClick={() => setOpenMenu(isRepoOpen ? null : "repo")} className={TRIGGER_CLS}>
            <span className="flex min-w-0 items-center gap-2 truncate">
              <FolderGit2 className="h-4 w-4 shrink-0 text-violet-600" />
              <span className={`truncate ${selectedRepo ? "text-slate-800" : "text-slate-500"}`}>{selectedRepo ? selectedRepo.name : "Repository"}</span>
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isRepoOpen ? "rotate-180" : ""}`} />
          </button>

          {isRepoOpen && (
            <div role="menu" className="absolute left-0 right-0 z-20 mt-2 space-y-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
              <button type="button" role="menuitem" className={MENU_ITEM_CLS} onClick={() => { setOpenMenu(null); resetCreateModal(); setShowModal(true); }}>
                <Plus className="h-4 w-4 text-violet-600" /> Create Repository
              </button>
              <button type="button" role="menuitem" className={MENU_ITEM_CLS} onClick={() => { setOpenMenu(null); setRepoUrlError(""); setRepoUrl(selectedRepo?.htmlUrl || ""); setShowUrlForm(true); }}>
                <FolderGit2 className="h-4 w-4 text-violet-600" /> Select Repository
              </button>
            </div>
          )}
        </div>

        <div className="relative">
          <label htmlFor="learning-track-dropdown-trigger" className="mb-1.5 block text-sm font-medium text-slate-700">Learning Track</label>
          <button id="learning-track-dropdown-trigger" type="button" aria-haspopup="listbox" aria-expanded={isTrackOpen} onClick={() => setOpenMenu(isTrackOpen ? null : "track")} className={TRIGGER_CLS}>
            <span className="flex min-w-0 items-center gap-2 truncate">
              <BookOpen className="h-4 w-4 shrink-0 text-violet-600" />
              <span className={`truncate ${selectedTrack ? "text-slate-800" : "text-slate-500"}`}>{selectedTrack ? selectedTrack.label : "Learning Track"}</span>
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isTrackOpen ? "rotate-180" : ""}`} />
          </button>

          {isTrackOpen && (
            <ul role="listbox" aria-label="Learning Track" className="absolute left-0 right-0 z-20 mt-2 space-y-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
              {TRACKS.map((track) => {
                const selected = selectedTrack?.slug === track.slug;
                return (
                  <li key={track.slug}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        setSelectedTrack(track);
                        setOpenMenu(null);
                        if (selectedRepo?.htmlUrl && isAuthenticated()) saveRepoForTrack(selectedRepo.htmlUrl, track);
                      }}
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

      {showUrlForm && (
        <form onSubmit={handleConnectRepoSubmit} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between">
            <label htmlFor="github-repo-url" className="text-sm font-medium text-slate-700">GitHub Repository URL</label>
            <button type="button" onClick={() => { setShowUrlForm(false); setRepoUrlError(""); }} className="text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer">
              Cancel
            </button>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input id="github-repo-url" type="url" value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} placeholder="https://github.com/username/repository-name" className={`flex-1 bg-white ${INPUT_CLS}`} />
            <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 transition-colors cursor-pointer">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving ? "Connecting..." : "Connect Repository"}
            </button>
          </div>
          {repoUrlError && (
            <div className="flex items-start gap-2 text-xs text-red-600">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{repoUrlError}</span>
            </div>
          )}
        </form>
      )}

      {selectedRepo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50/50 px-4 py-3 text-sm">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Selected Repository</p>
            <p className="truncate font-semibold text-slate-800">{selectedRepo.fullName || selectedRepo.name}</p>
          </div>
          {selectedRepo.htmlUrl && (
            <a href={selectedRepo.htmlUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors">
              Open Repo <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {saving && !showUrlForm && (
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

  const newRepoGitHubUrl = form.name.trim()
    ? buildGitHubNewRepoUrl({ name: form.name, description: form.description, isPrivate: form.isPrivate })
    : "https://github.com/new";

  const createRepoModal = showModal && (
    <div role="dialog" aria-modal="true" aria-labelledby="create-repo-modal-title" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2 id="create-repo-modal-title" className="text-lg font-bold text-slate-800">Create GitHub Repository</h2>
          <button type="button" aria-label="Close modal" onClick={closeCreateModal} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleCreateSubmit} className="mt-5 space-y-4">
          {createStep === "details" ? (
            <>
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
              <p className="rounded-xl border border-violet-100 bg-violet-50/60 px-3.5 py-2.5 text-xs text-slate-600">
                This will open GitHub&apos;s pre-filled repository creation page in a new tab. After creating it, come back here to connect it to your {(selectedTrack || TRACKS[0]).label} track.
              </p>
            </>
          ) : (
            <>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-800">
                Finish creating <span className="font-semibold">{form.name.trim()}</span> on GitHub, then confirm the repository URL below to link it to your <span className="font-semibold">{(selectedTrack || TRACKS[0]).label}</span> track.
              </div>
              <div>
                <label htmlFor="created-repo-url" className="mb-1.5 block text-sm font-medium text-slate-700">Created Repository URL</label>
                <input id="created-repo-url" type="url" value={pendingRepoUrl} onChange={(e) => setPendingRepoUrl(e.target.value)} placeholder="https://github.com/username/repository-name" className={INPUT_CLS} />
              </div>
              <a href={newRepoGitHubUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700 hover:underline">
                Re-open GitHub repository creation page <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </>
          )}
          {createError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{createError}</span>
            </div>
          )}
          <div className="flex justify-end gap-3 pt-2">
            {createStep === "confirm" ? (
              <button type="button" onClick={() => { setCreateError(""); setCreateStep("details"); }} disabled={creating} className="rounded-full border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer">
                Back
              </button>
            ) : (
              <button type="button" onClick={closeCreateModal} disabled={creating} className="rounded-full border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer">
                Cancel
              </button>
            )}
            <button type="submit" disabled={creating} className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 transition-colors cursor-pointer">
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              {createStep === "details" ? (
                <>Create on GitHub <ExternalLink className="h-3.5 w-3.5" /></>
              ) : creating ? "Connecting..." : "Connect Repository"}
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
              <p className="text-sm text-slate-500">Local UI preview without login or GitHub authentication.</p>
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
          {[
            ["Name", user?.fullName || user?.name || "Learner"],
            ["Email", user?.email || "learner@example.com"],
            ["Track", "Backend Development"],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-xs font-semibold text-slate-400 uppercase">{label}</p>
              <p className="text-lg font-medium text-slate-800">{value}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <button onClick={() => navigate("/roadmap")} className="rounded-full bg-violet-600 px-6 py-2.5 font-semibold text-white hover:bg-violet-700 cursor-pointer">
            View My Roadmap
          </button>
          <button onClick={() => navigate("/dashboard")} className="rounded-full border border-slate-300 px-6 py-2.5 font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer">
            Dashboard
          </button>
        </div>

        <MentorActivationSection user={user} navigate={navigate} />

        <div className="mt-6 border-t border-slate-100 pt-6">
          <button type="button" aria-expanded={showGitHub} onClick={() => setShowGitHub((prev) => !prev)} className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer">
            <GitHubIcon className="h-4 w-4" /> GitHub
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
                    <p className="text-sm text-slate-500">Link your GitHub account to sync your developer profile and repositories.</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-500">GitHub Status:</span>
                  <span className={connection ? "inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700" : "inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600"}>
                    {connection ? <><CheckCircle2 className="h-3.5 w-3.5" /> Connected</> : "Not Connected"}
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
                          <p className="text-xs text-slate-500">Connected on {new Date(connection.connectedAt).toLocaleDateString()}</p>
                        )}
                      </div>
                      <a href={`https://github.com/${connection.username}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors">
                        View Profile <ExternalLink className="h-4 w-4" />
                      </a>
                    </div>
                  </div>

                  {repoSelectors}

                  <button type="button" onClick={handleDisconnect} className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-5 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-100 transition-colors cursor-pointer">
                    <Unlink className="h-4 w-4" /> Disconnect GitHub
                  </button>
                </div>
              ) : (
                <div className="mt-6 space-y-6">
                  <button type="button" onClick={handleGithubOAuth} className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer">
                    <GitHubIcon className="h-5 w-5" /> Connect with GitHub Auth
                  </button>

                  <div className="relative flex items-center justify-center">
                    <div className="w-full border-t border-slate-200" />
                    <span className="bg-white px-3 text-xs font-medium uppercase text-slate-400">or link username</span>
                    <div className="w-full border-t border-slate-200" />
                  </div>

                  <form onSubmit={handleConnectUsername} className="space-y-3">
                    <label htmlFor="github-username" className="block text-sm font-medium text-slate-700">GitHub Username or Profile URL</label>
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <input id="github-username" type="text" value={usernameInput} onChange={(e) => setUsernameInput(e.target.value)} placeholder="e.g. octocat or github.com/octocat" className={`flex-1 ${INPUT_CLS}`} />
                      <button type="submit" disabled={connectingUsername} className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 transition-colors cursor-pointer">
                        {connectingUsername && <Loader2 className="h-4 w-4 animate-spin" />}
                        {connectingUsername ? "Verifying..." : "Connect Account"}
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
