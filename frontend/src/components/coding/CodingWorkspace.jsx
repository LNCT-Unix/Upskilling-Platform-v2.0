import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";
import { apiFetch } from "../../api/auth";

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

    if (!/^https?:\/\/github\.com\/[^/\s]+\/[^/\s]+/i.test(trimmedUrl)) {
      setSubmitError("Please enter a valid GitHub repository URL.");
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

      setHasSavedRepo(true);
      setMessage("Repository submitted successfully for verification.");

      const skillIdentifier = state?.skillSlug || state?.skillId || skillId;
      navigate(
        `/coding-verify/${encodeURIComponent(skillIdentifier)}?track=${encodeURIComponent(resolvedTrack)}`,
        {
          state: {
            stepId: state?.stepId,
            stepTitle: state?.stepTitle,
            track: resolvedTrack,
            skillId: state?.skillId || "",
            skillSlug: state?.skillSlug || "",
            topics: Array.isArray(state?.topics) ? state.topics : [],
            taskDescription: question?.questionText || "",
          },
        }
      );
    } catch (err) {
      setSubmitError(err.message || "Could not submit repository link.");
    } finally {
      setSubmitting(false);
    }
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
