import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CheckCircle2, ExternalLink, FolderGit2 } from "lucide-react";
import { API_BASE_URL } from "../../api/config";
import { apiFetch } from "../../api/auth";

function formatTimestamp(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString();
}

function getRepoDisplayName(repo) {
  if (repo?.owner && repo?.repoName) return `${repo.owner}/${repo.repoName}`;
  if (repo?.repoName) return repo.repoName;
  if (repo?.repoUrl) {
    try {
      const parts = new URL(repo.repoUrl).pathname.replace(/^\/+|\/+$/g, "").split("/");
      if (parts.length >= 2) return `${parts[0]}/${parts[1].replace(/\.git$/i, "")}`;
    } catch {
      // Ignore invalid URL parsing
    }
  }
  return "Connected Repository";
}

function pickQuestion(questions, hints) {
  const cleanHints = hints.map((h) => String(h || "").toLowerCase().trim()).filter(Boolean);
  if (cleanHints.length === 0) return questions[0] || null;

  return (
    questions.find((q) => {
      const topicName = String(q.topicName || "").toLowerCase();
      const topicId = String(q.topicId || "").toLowerCase();
      return cleanHints.some(
        (hint) => topicId === hint || topicName.includes(hint) || hint.includes(topicName)
      );
    }) || questions[0] || null
  );
}

function CodingWorkspace({ track = "" }) {
  const { skillId } = useParams();
  const [searchParams] = useSearchParams();
  const { state } = useLocation();
  const navigate = useNavigate();

  const resolvedTrack =
    track || state?.track || searchParams.get("track") || "backend-development";

  const [question, setQuestion] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [repoUrl, setRepoUrl] = useState("");
  const [hasSavedRepo, setHasSavedRepo] = useState(false);
  const [connectedRepo, setConnectedRepo] = useState(null);
  const [showRepoDetails, setShowRepoDetails] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadData() {
      setLoading(true);
      setError("");

      try {
        const res = await apiFetch(
          `${API_BASE_URL}/roadmap/questions?track=${encodeURIComponent(resolvedTrack)}`,
          { signal: controller.signal }
        );

        if (!res.ok) {
          throw new Error(`Could not load coding question (${res.status}).`);
        }

        const data = await res.json();
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error("No coding question found for this track.");
        }

        const hints = [
          ...(Array.isArray(state?.topics) ? state.topics : []),
          state?.stepTitle,
          skillId,
        ];
        setQuestion(pickQuestion(data, hints));
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message || "Something went wrong.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }

      // Pre-fill repository link if user already saved one for this track
      try {
        const repoRes = await apiFetch(
          `${API_BASE_URL}/github/repository?track=${encodeURIComponent(resolvedTrack)}`,
          { signal: controller.signal }
        );
        if (repoRes.ok) {
          const repo = await repoRes.json();
          if (!controller.signal.aborted && repo?.repoUrl) {
            setRepoUrl(repo.repoUrl);
            setHasSavedRepo(true);
            setConnectedRepo(repo);
          }
        }
      } catch {
        // Ignore if not linked yet
      }
    }

    loadData();
    return () => controller.abort();
  }, [resolvedTrack, skillId, state]);

  async function handleSubmit(e) {
    e.preventDefault();
    setMessage("");
    setSubmitError("");

    const trimmedUrl = repoUrl.trim();
    if (!trimmedUrl) {
      setSubmitError("Please enter your repository link.");
      return;
    }

    if (!/^https:\/\/github\.com\/[^/\s]+\/[^/\s]+/i.test(trimmedUrl)) {
      setSubmitError("Please enter a valid GitHub repository URL (https://github.com/owner/repository).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch(`${API_BASE_URL}/github/repository`, {
        method: hasSavedRepo ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ track: resolvedTrack, repoUrl: trimmedUrl }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || `Submission failed (${res.status}).`);
      }

      let repoDetails = data && typeof data === "object" ? data : {};
      // Refresh details from the same /github/repository endpoint used to connect the repo
      try {
        const detailsRes = await apiFetch(
          `${API_BASE_URL}/github/repository?track=${encodeURIComponent(resolvedTrack)}`
        );
        if (detailsRes.ok) {
          const fetched = await detailsRes.json().catch(() => null);
          if (fetched && typeof fetched === "object") {
            repoDetails = { ...repoDetails, ...fetched };
          }
        }
      } catch {
        // Fall back to POST/PUT response data
      }

      const finalRepo = {
        ...repoDetails,
        repoUrl: repoDetails.repoUrl || trimmedUrl,
        trackSlug: repoDetails.trackSlug || resolvedTrack,
      };
      setConnectedRepo(finalRepo);
      setRepoUrl(finalRepo.repoUrl);
      setHasSavedRepo(true);
      setMessage("Repository submitted successfully for verification.");
      setShowRepoDetails(true);
    } catch (err) {
      setSubmitError(err.message || "Could not submit repository link.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleProceedToVerification() {
    const skillIdentifier = state?.skillSlug || state?.skillId || skillId;
    navigate(
      `/coding-verify/${encodeURIComponent(skillIdentifier)}?track=${encodeURIComponent(resolvedTrack)}`,
      {
        state: {
          stepId: state?.stepId,
          stepTitle: state?.stepTitle || question?.topicName || "",
          track: resolvedTrack,
          skillId: state?.skillId || "",
          skillSlug: state?.skillSlug || "",
          repoUrl: connectedRepo?.repoUrl || repoUrl.trim(),
          topics: Array.isArray(state?.topics) ? state.topics : [],
          taskDescription: question?.questionText || "",
        },
      }
    );
  }

  if (showRepoDetails && connectedRepo) {
    const repoDisplayName = getRepoDisplayName(connectedRepo);
    const createdLabel = formatTimestamp(connectedRepo.createdAt);
    const updatedLabel = formatTimestamp(connectedRepo.updatedAt);

    return (
      <main className="min-h-screen bg-slate-50 px-4 py-10">
        <div className="mx-auto max-w-2xl space-y-6">
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setShowRepoDetails(false)}
              className="text-sm font-medium text-violet-700 hover:underline cursor-pointer"
            >
              ← Back to Coding Question
            </button>
            <button
              type="button"
              onClick={() => navigate(`/roadmap?track=${encodeURIComponent(resolvedTrack)}`)}
              className="text-sm font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
            >
              Back to Roadmap
            </button>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  Repository Connected
                </span>
                <h1 className="text-xl font-bold text-slate-900">
                  Connected Repository Details
                </h1>
                {message && (
                  <p className="text-sm text-slate-600">{message}</p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FolderGit2 className="h-5 w-5 shrink-0 text-violet-600" />
                  <p className="truncate text-base font-semibold text-slate-900">
                    {repoDisplayName}
                  </p>
                </div>
                {connectedRepo.repoUrl && (
                  <a
                    href={connectedRepo.repoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Open Repo <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <dl className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 text-sm sm:grid-cols-2">
                {connectedRepo.owner && (
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Owner
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-800">{connectedRepo.owner}</dd>
                  </div>
                )}
                {connectedRepo.repoName && (
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Repository Name
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-800">{connectedRepo.repoName}</dd>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Repository URL
                  </dt>
                  <dd className="mt-0.5 break-all font-medium text-violet-700">
                    <a
                      href={connectedRepo.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:underline"
                    >
                      {connectedRepo.repoUrl}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Learning Track
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-800">
                    {connectedRepo.trackName || connectedRepo.trackSlug || resolvedTrack}
                  </dd>
                </div>
                {createdLabel && (
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Connected At
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-800">{createdLabel}</dd>
                  </div>
                )}
                {updatedLabel && (
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Last Updated
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-800">{updatedLabel}</dd>
                  </div>
                )}
              </dl>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
              <button
                type="button"
                onClick={() => setShowRepoDetails(false)}
                className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                ← Back to Coding Question
              </button>
              <button
                type="button"
                onClick={handleProceedToVerification}
                className="rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 cursor-pointer"
              >
                Proceed to Verification →
              </button>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <button
          type="button"
          onClick={() => navigate(`/roadmap?track=${encodeURIComponent(resolvedTrack)}`)}
          className="text-sm font-medium text-violet-700 hover:underline cursor-pointer"
        >
          ← Back to Roadmap
        </button>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
          {loading && (
            <p className="text-sm text-slate-500">Loading coding question...</p>
          )}

          {!loading && error && (
            <p className="text-sm font-medium text-red-600">{error}</p>
          )}

          {!loading && !error && question && (
            <>
              <div className="space-y-2">
                {question.topicName && (
                  <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">
                    {question.topicName}
                  </p>
                )}
                <h1 className="text-xl font-bold text-slate-900">Coding Question</h1>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {question.questionText}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4 border-t border-slate-100 pt-5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="repo-url"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Repository Link
                  </label>
                  <input
                    id="repo-url"
                    type="url"
                    value={repoUrl}
                    onChange={(e) => setRepoUrl(e.target.value)}
                    placeholder="https://github.com/username/repository"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500"
                  />
                </div>

                {submitError && (
                  <p className="text-sm text-red-600">{submitError}</p>
                )}
                {message && (
                  <p className="text-sm font-medium text-emerald-600">{message}</p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Submitting..." : "Submit & Verify"}
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

export default CodingWorkspace;
