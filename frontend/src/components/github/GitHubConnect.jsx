import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, ExternalLink, Unlink } from "lucide-react";
import { API_BASE_URL } from "../../api/config";
import { getCurrentUser } from "../../api/auth";

const GITHUB_STORAGE_KEY = "github_connection";
const GITHUB_USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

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

  if (user?.githubUsername) {
    return {
      username: user.githubUsername,
      method: "OAuth",
      connectedAt: null,
    };
  }

  return null;
}

function GitHubIcon({ className = "h-5 w-5" }) {
  return (
    <svg
      className={`${className} fill-current`}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

export default function GitHubConnect() {
  const navigate = useNavigate();
  const currentUser = getCurrentUser();

  const [connection, setConnection] = useState(() =>
    loadSavedConnection(currentUser)
  );
  const [usernameInput, setUsernameInput] = useState("");
  const [error, setError] = useState("");

  function handleGithubOAuth() {
    setError("");
    const apiRoot = API_BASE_URL.replace(/\/+$/, "");
    const backendOrigin = apiRoot.replace(/\/api\/?$/, "");
    window.location.href = `${backendOrigin}/oauth2/authorization/github`;
  }

  function handleConnectUsername(e) {
    e.preventDefault();
    setError("");

    const trimmed = usernameInput
      .trim()
      .replace(/^https?:\/\/github\.com\//i, "")
      .replace(/^@/, "")
      .replace(/\/+$/, "");

    if (!trimmed) {
      setError("Please enter your GitHub username.");
      return;
    }

    if (!GITHUB_USERNAME_REGEX.test(trimmed)) {
      setError("Please enter a valid GitHub username.");
      return;
    }

    const nextConnection = {
      username: trimmed,
      method: "Username",
      connectedAt: new Date().toISOString(),
    };

    localStorage.setItem(GITHUB_STORAGE_KEY, JSON.stringify(nextConnection));
    setConnection(nextConnection);
    setUsernameInput("");
  }

  function handleDisconnect() {
    localStorage.removeItem(GITHUB_STORAGE_KEY);
    setConnection(null);
    setError("");
  }

  return (
    <div className="mx-auto max-w-2xl p-8">
      <div className="rounded-2xl bg-white p-8 shadow">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
              <GitHubIcon className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-800">
                GitHub Connect
              </h1>
              <p className="text-sm text-slate-500">
                Link your GitHub account to sync your developer profile and repositories.
              </p>
            </div>
          </div>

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

        {connection ? (
          <div className="mt-6 space-y-5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Connected Account
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-lg font-semibold text-slate-800">
                    @{connection.username}
                  </p>
                  {connection.connectedAt && (
                    <p className="text-xs text-slate-500">
                      Connected on{" "}
                      {new Date(connection.connectedAt).toLocaleDateString()}
                    </p>
                  )}
                </div>

                <a
                  href={`https://github.com/${connection.username}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  View Profile
                  <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDisconnect}
              className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-5 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-100 transition-colors cursor-pointer"
            >
              <Unlink className="h-4 w-4" />
              Disconnect GitHub
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            <div>
              <button
                type="button"
                onClick={handleGithubOAuth}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <GitHubIcon className="h-5 w-5" />
                Connect with GitHub OAuth
              </button>
            </div>

            <div className="relative flex items-center justify-center">
              <div className="w-full border-t border-slate-200" />
              <span className="bg-white px-3 text-xs font-medium uppercase text-slate-400">
                or link username
              </span>
              <div className="w-full border-t border-slate-200" />
            </div>

            <form onSubmit={handleConnectUsername} className="space-y-3">
              <label
                htmlFor="github-username"
                className="block text-sm font-medium text-slate-700"
              >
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
              {error && <p className="text-sm text-red-600">{error}</p>}
            </form>
          </div>
        )}

        <div className="mt-8 flex flex-wrap gap-3 border-t border-slate-100 pt-6">
          <button
            type="button"
            onClick={() => navigate("/profile")}
            className="rounded-full bg-violet-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 transition-colors cursor-pointer"
          >
            Go to Profile
          </button>
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="rounded-full border border-slate-300 px-6 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
