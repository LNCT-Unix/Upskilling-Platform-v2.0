import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Lock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { API_BASE_URL } from "../../api/config";
import { apiFetch, clearAuthSession } from "../../api/auth";
import { DEFAULT_TRACK_ID } from "../skillgraph/graphUtils";
import { getStepId, getStepTopics, getTopicKey } from "../roadmap/roadmapUtils";

const PASSED_SKILL_STATUSES = ["MASTERED", "COMPLETED"];
const POLL_INTERVAL_MS = 1500;
const MAX_START_POLLS = 40;
const MAX_SUBMIT_POLLS = 40;

const GITHUB_OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const GITHUB_REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getQuestionText = (q) => q?.question || q?.questionText || q?.text || "";

function parseGitHubAddress(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.port) return null;

  const host = url.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") return null;

  const segments = url.pathname.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
  if (segments.length < 2) return null;

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, "");
  if (
    !GITHUB_OWNER_PATTERN.test(owner) ||
    !GITHUB_REPO_PATTERN.test(repo) ||
    repo === "." ||
    repo === ".."
  ) {
    return null;
  }

  const kind = segments[2];
  const isFileOrFolderAddress =
    (kind === "blob" || kind === "tree") &&
    segments.length >= 5 &&
    !segments.slice(4).some((part) => part === "." || part === "..");
  if (segments.length > 2 && !isFileOrFolderAddress) return null;

  return {
    owner,
    repo,
    rootUrl: `https://github.com/${owner}/${repo}`,
  };
}

function getOptions(question) {
  const options = question?.options;
  if (Array.isArray(options)) {
    return options.map((option, index) =>
      typeof option === "string"
        ? { key: String.fromCharCode(65 + index), text: option }
        : {
            key: String(option.key ?? option.id ?? index),
            text: option.text ?? option.label ?? option.value,
          }
    );
  }
  if (options && typeof options === "object") {
    return Object.entries(options).map(([key, text]) => ({ key, text }));
  }
  return null;
}

function evaluateCategoriesCompletion(categories, completedTopics, skillStatuses) {
  if (!Array.isArray(categories) || categories.length === 0) {
    return { total: 0, completedCount: 0, allCompleted: false };
  }

  const completedSet = new Set(Array.isArray(completedTopics) ? completedTopics : []);

  const isStepCompleted = (step) => {
    if (step?.skillId) {
      const status = String(skillStatuses?.[step.skillId] || "").toUpperCase();
      return PASSED_SKILL_STATUSES.includes(status);
    }
    const topics = getStepTopics(step);
    return (
      topics.length > 0 &&
      topics.every((topic, index) => completedSet.has(getTopicKey(step, topic, index)))
    );
  };

  let completedCount = 0;
  categories.forEach((category) => {
    const steps = category?.steps || [];
    if (steps.length > 0 && steps.every(isStepCompleted)) {
      completedCount += 1;
    }
  });

  return {
    total: categories.length,
    completedCount,
    allCompleted: completedCount === categories.length,
  };
}

function buildTaskDescription(question) {
  if (!question) return "";
  const parts = [];
  if (question.title) parts.push(question.title);
  if (question.questionText) parts.push(question.questionText);
  if (Array.isArray(question.requirements) && question.requirements.length > 0) {
    parts.push("Requirements:\n- " + question.requirements.join("\n- "));
  }
  return parts.join("\n\n").slice(0, 2000);
}

function getStatusBadgeClasses(status) {
  const normalized = String(status || "").toUpperCase();
  if (normalized === "PASSED" || normalized === "COMPLETED") {
    return "bg-emerald-100 text-emerald-700";
  }
  if (normalized === "FAILED" || normalized === "CODE_REJECTED" || normalized === "NOT PASSED") {
    return "bg-rose-100 text-rose-700";
  }
  if (normalized === "QUEUED" || normalized === "PENDING" || normalized === "PROCESSING") {
    return "bg-amber-100 text-amber-700";
  }
  return "bg-violet-100 text-violet-700";
}

export default function MajorProject() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [searchParams] = useSearchParams();

  const track =
    state?.track || searchParams.get("track") || "backend-development";
  const initialTrackId =
    state?.trackId || searchParams.get("trackId") || "";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [completion, setCompletion] = useState({
    total: 0,
    completedCount: 0,
    allCompleted: false,
  });

  const [trackId, setTrackId] = useState(initialTrackId);
  const [projectQuestion, setProjectQuestion] = useState(null);
  const [questionLoading, setQuestionLoading] = useState(false);

  const [repoUrl, setRepoUrl] = useState("");
  const [hasSavedRepo, setHasSavedRepo] = useState(false);
  const [submittedRepoUrl, setSubmittedRepoUrl] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [verifying, setVerifying] = useState(false);

  const [verificationResponse, setVerificationResponse] = useState(null);
  const [sessionId, setSessionId] = useState("");
  const [followUpQuestions, setFollowUpQuestions] = useState([]);
  const [followUpAnswers, setFollowUpAnswers] = useState([]);
  const [submittingAnswers, setSubmittingAnswers] = useState(false);
  const [answersError, setAnswersError] = useState("");

  const mountedRef = useRef(true);
  const pollRunRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isActiveRun = useCallback(
    (runId) => mountedRef.current && pollRunRef.current === runId,
    []
  );

  const handleUnauthorized = useCallback(() => {
    clearAuthSession();
    navigate("/login");
  }, [navigate]);

  const fetchRandomQuestion = useCallback(
    async (resolvedTrackId, signal) => {
      setQuestionLoading(true);
      setLoadError("");
      try {
        const res = await apiFetch(
          `${API_BASE_URL}/major-projects/random?trackId=${encodeURIComponent(resolvedTrackId)}`,
          { method: "GET", signal }
        );

        if (res.status === 401) {
          handleUnauthorized();
          return;
        }

        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            body?.message || body?.error || `Could not load major project question (${res.status}).`
          );
        }

        const question = body?.data ?? body;
        if (!signal?.aborted && question) {
          setProjectQuestion(question);
        }
      } catch (err) {
        if (err.name !== "AbortError" && !signal?.aborted) {
          setLoadError(err.message || "Could not load major project question.");
        }
      } finally {
        if (!signal?.aborted) {
          setQuestionLoading(false);
        }
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    const controller = new AbortController();

    async function loadPage() {
      setLoading(true);
      setLoadError("");

      try {
        const trackQuery = `track=${encodeURIComponent(track)}`;
        const [roadmapRes, progressRes] = await Promise.all([
          apiFetch(`${API_BASE_URL}/roadmap?${trackQuery}`, {
            method: "GET",
            credentials: "include",
            signal: controller.signal,
          }),
          apiFetch(`${API_BASE_URL}/roadmap/progress?${trackQuery}`, {
            method: "GET",
            credentials: "include",
            signal: controller.signal,
          }),
        ]);

        if (roadmapRes.status === 401 || progressRes.status === 401) {
          handleUnauthorized();
          return;
        }

        if (!roadmapRes.ok) {
          throw new Error(`Could not load roadmap (${roadmapRes.status}).`);
        }

        const roadmapData = await roadmapRes.json();
        const progressData = progressRes.ok ? await progressRes.json() : {};
        const categories = roadmapData?.categories || [];
        const completedTopics = Array.isArray(progressData?.completed)
          ? progressData.completed
          : [];
        const skillStatuses =
          progressData?.skillStatuses && typeof progressData.skillStatuses === "object"
            ? progressData.skillStatuses
            : {};

        const status = evaluateCategoriesCompletion(
          categories,
          completedTopics,
          skillStatuses
        );
        if (!controller.signal.aborted) {
          setCompletion(status);
        }

        if (!status.allCompleted) {
          return;
        }

        // Pre-fill saved repository if already linked, and grab trackId if available
        let resolvedTrackId = initialTrackId;
        try {
          const repoRes = await apiFetch(
            `${API_BASE_URL}/github/repository?${trackQuery}`,
            { method: "GET", signal: controller.signal }
          );
          if (repoRes.ok) {
            const repo = await repoRes.json();
            if (!controller.signal.aborted && repo) {
              if (repo.repoUrl) {
                setRepoUrl(repo.repoUrl);
                setHasSavedRepo(true);
              }
              if (!resolvedTrackId && repo.trackId) {
                resolvedTrackId = repo.trackId;
              }
            }
          }
        } catch {
          // Repository might not be linked yet
        }

        if (!resolvedTrackId && track === "backend-development") {
          resolvedTrackId = DEFAULT_TRACK_ID;
        }

        if (!resolvedTrackId) {
          // Try extracting trackId from categories/steps if present, else fallback
          const stepWithTrack = categories
            .flatMap((cat) => cat?.steps || [])
            .find((step) => step?.trackId || getStepId(step) === "track");
          resolvedTrackId = stepWithTrack?.trackId || DEFAULT_TRACK_ID;
        }

        if (!controller.signal.aborted) {
          setTrackId(resolvedTrackId);
        }

        await fetchRandomQuestion(resolvedTrackId, controller.signal);
      } catch (err) {
        if (err.name !== "AbortError" && !controller.signal.aborted) {
          setLoadError(err.message || "Failed to load major project page.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadPage();
    return () => controller.abort();
  }, [fetchRandomQuestion, handleUnauthorized, initialTrackId, track]);

  const pollRequestStatus = useCallback(
    async (requestId, runId) => {
      for (let attempt = 0; attempt < MAX_START_POLLS; attempt++) {
        await delay(POLL_INTERVAL_MS);
        if (!isActiveRun(runId)) return null;

        const res = await apiFetch(
          `${API_BASE_URL}/github/verify/requests/${encodeURIComponent(requestId)}/status`,
          { method: "GET" }
        );

        if (res.status === 401) {
          handleUnauthorized();
          return null;
        }

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.message || data?.error || `HTTP ${res.status}`);
        }
        if (!isActiveRun(runId)) return null;

        setVerificationResponse(data);

        if (data.kafkaSynced || (data.status && data.status !== "QUEUED")) {
          return data;
        }
      }
      throw new Error("Verification is taking longer than expected. Please check again shortly.");
    },
    [handleUnauthorized, isActiveRun]
  );

  const pollSessionStatus = useCallback(
    async (id, runId) => {
      for (let attempt = 0; attempt < MAX_SUBMIT_POLLS; attempt++) {
        const res = await apiFetch(
          `${API_BASE_URL}/github/verify/sessions/${encodeURIComponent(id)}/status`,
          { method: "GET" }
        );

        if (res.status === 401) {
          handleUnauthorized();
          return null;
        }

        if (!isActiveRun(runId)) return null;

        if (res.ok) {
          const current = await res.json().catch(() => null);
          if (!isActiveRun(runId)) return null;
          if (current) {
            setVerificationResponse(current);
            if (current.kafkaSynced || current.evaluation) {
              return current;
            }
          }
        }

        await delay(POLL_INTERVAL_MS);
        if (!isActiveRun(runId)) return null;
      }
      return null;
    },
    [handleUnauthorized, isActiveRun]
  );

  async function handleSubmitAndVerify(e) {
    e.preventDefault();
    setSubmitError("");
    setAnswersError("");

    const trimmedUrl = repoUrl.trim();
    if (!trimmedUrl) {
      setSubmitError("Please enter your GitHub repository URL.");
      return;
    }

    const parsedAddress = parseGitHubAddress(trimmedUrl);
    if (!parsedAddress) {
      setSubmitError(
        "Please enter a valid GitHub repository URL (for example, https://github.com/username/repository)."
      );
      return;
    }

    const runId = ++pollRunRef.current;
    setVerifying(true);
    setVerificationResponse(null);
    setFollowUpQuestions([]);
    setFollowUpAnswers([]);
    setSessionId("");

    try {
      // 1. Save or update the linked GitHub repository for this track
      const repoRes = await apiFetch(`${API_BASE_URL}/github/repository`, {
        method: hasSavedRepo ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ track, repoUrl: parsedAddress.rootUrl }),
      });

      if (repoRes.status === 401) {
        handleUnauthorized();
        return;
      }

      const repoData = await repoRes.json().catch(() => ({}));
      if (!repoRes.ok) {
        throw new Error(
          repoData?.message || repoData?.error || `Failed to save repository (${repoRes.status}).`
        );
      }

      if (!isActiveRun(runId)) return;
      setHasSavedRepo(true);
      setSubmittedRepoUrl(trimmedUrl);

      // 2. Start GitHub verification on the gateway
      const payload = {
        track,
        repoUrl: trimmedUrl,
        topicOrMilestone: (projectQuestion?.title || "Major Project").slice(0, 200),
      };
      const taskDescription = buildTaskDescription(projectQuestion);
      if (taskDescription) {
        payload.taskDescription = taskDescription;
      }

      const startRes = await apiFetch(`${API_BASE_URL}/github/verify/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (startRes.status === 401) {
        handleUnauthorized();
        return;
      }

      let data = await startRes.json().catch(() => ({}));
      if (!startRes.ok || data.success === false) {
        throw new Error(
          data?.message || data?.error || `Verification request failed (${startRes.status}).`
        );
      }

      if (!isActiveRun(runId)) return;
      setVerificationResponse(data);

      // 3. Poll if queued asynchronously via Kafka
      const hasQuestions = Array.isArray(data.questions) && data.questions.length > 0;
      if (!hasQuestions && !data.evaluation && data.status === "QUEUED" && data.requestId) {
        const polled = await pollRequestStatus(data.requestId, runId);
        if (!polled || !isActiveRun(runId)) return;
        data = polled;
      }

      if (data.sessionId) {
        setSessionId(data.sessionId);
      }

      if (Array.isArray(data.questions) && data.questions.length > 0) {
        setFollowUpQuestions(data.questions);
        setFollowUpAnswers(data.questions.map(() => ""));
      }
    } catch (err) {
      if (isActiveRun(runId)) {
        setSubmitError(err.message || "Could not submit and verify repository.");
      }
    } finally {
      if (isActiveRun(runId)) {
        setVerifying(false);
      }
    }
  }

  async function handleSubmitFollowUpAnswers(e) {
    e.preventDefault();
    if (!sessionId || submittingAnswers) return;

    const cleanedAnswers = followUpAnswers.map((a) => String(a ?? "").trim());
    if (cleanedAnswers.some((a) => !a)) {
      setAnswersError("Please answer all verification questions before submitting.");
      return;
    }

    const runId = ++pollRunRef.current;
    setSubmittingAnswers(true);
    setAnswersError("");

    try {
      const res = await apiFetch(
        `${API_BASE_URL}/github/verify/${encodeURIComponent(sessionId)}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userAnswers: cleanedAnswers }),
        }
      );

      if (res.status === 401) {
        handleUnauthorized();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(
          data?.message || data?.error || `Failed to submit answers (${res.status}).`
        );
      }

      if (!isActiveRun(runId)) return;
      setVerificationResponse(data);

      if (!data.kafkaSynced && !data.evaluation) {
        const evaluated = await pollSessionStatus(sessionId, runId);
        if (!evaluated && isActiveRun(runId)) {
          setAnswersError("Evaluation is taking longer than expected. Please check again shortly.");
        }
      }
    } catch (err) {
      if (isActiveRun(runId)) {
        setAnswersError(err.message || "Failed to verify answers.");
      }
    } finally {
      if (isActiveRun(runId)) {
        setSubmittingAnswers(false);
      }
    }
  }

  const updateFollowUpAnswer = (index, value) => {
    setFollowUpAnswers((prev) =>
      prev.map((item, i) => (i === index ? value : item))
    );
  };

  const verification = verificationResponse?.verification;
  const evaluation = verificationResponse?.evaluation;
  const status = verificationResponse?.status;
  const normalizedStatus = String(status || "").toUpperCase();
  const isPendingEvaluation =
    submittingAnswers ||
    normalizedStatus === "QUEUED" ||
    normalizedStatus === "SUBMITTED";
  const isPassed =
    !isPendingEvaluation &&
    (evaluation?.passed === true ||
      normalizedStatus === "PASSED" ||
      normalizedStatus === "COMPLETED");
  const isFailed =
    !isPendingEvaluation &&
    (evaluation?.passed === false ||
      normalizedStatus === "FAILED" ||
      normalizedStatus === "CODE_REJECTED");

  // Loading state
  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center">
        <p className="text-base font-semibold text-violet-700">
          Loading major project...
        </p>
      </div>
    );
  }

  // Locked state if not all categories are completed
  if (!completion.allCompleted && !loadError) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12">
        <button
          type="button"
          onClick={() => navigate(`/roadmap?track=${encodeURIComponent(track)}`)}
          className="mb-6 text-sm font-semibold text-violet-700 hover:underline cursor-pointer"
        >
          ← Back to Roadmap
        </button>

        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <Lock className="h-7 w-7" />
          </div>
          <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
            Locked
          </span>
          <h1 className="text-2xl font-bold text-slate-900">
            Major Project is Locked
          </h1>
          <p className="mx-auto max-w-md text-sm text-slate-600">
            Complete all categories in your learning roadmap to unlock your capstone
            major project and submit your repository for backend verification.
          </p>
          {completion.total > 0 && (
            <p className="text-sm font-semibold text-violet-700">
              {completion.completedCount} of {completion.total} categories completed
            </p>
          )}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => navigate(`/roadmap?track=${encodeURIComponent(track)}`)}
              className="rounded-full bg-violet-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 cursor-pointer"
            >
              Continue Roadmap →
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      {/* Header / Back navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/roadmap?track=${encodeURIComponent(track)}`)}
          className="text-sm font-semibold text-violet-700 hover:underline cursor-pointer"
        >
          ← Back to Roadmap
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          All {completion.total} Categories Completed
        </span>
      </div>

      {/* Page Title */}
      <header className="space-y-1">
        <h1 className="text-3xl font-bold text-slate-900">Major Project</h1>
        <p className="text-sm text-slate-600">
          Build your capstone project based on the prompt below, then submit your
          GitHub repository to verify it with the backend.
        </p>
      </header>

      {/* Error loading question */}
      {loadError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 space-y-3">
          <p className="text-sm font-semibold text-rose-700">{loadError}</p>
          <button
            type="button"
            onClick={() => fetchRandomQuestion(trackId || DEFAULT_TRACK_ID)}
            className="rounded-full bg-violet-600 px-5 py-2 text-xs font-semibold text-white hover:bg-violet-700 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Major Project Question Card */}
      {projectQuestion && (
        <section className="rounded-2xl border border-violet-100 bg-white p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-violet-100 px-3 py-0.5 text-xs font-bold text-violet-700">
                  Capstone Project
                  {projectQuestion.questionNumber
                    ? ` #${projectQuestion.questionNumber}`
                    : ""}
                </span>
                <span className="rounded-full bg-slate-100 px-3 py-0.5 text-xs font-semibold text-slate-600">
                  {track}
                </span>
              </div>
              <h2 className="text-2xl font-bold text-slate-900">
                {projectQuestion.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => fetchRandomQuestion(trackId || DEFAULT_TRACK_ID)}
              disabled={questionLoading || verifying}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${questionLoading ? "animate-spin" : ""}`}
              />
              {questionLoading ? "Loading..." : "New Question"}
            </button>
          </div>

          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
            {projectQuestion.questionText}
          </p>

          {Array.isArray(projectQuestion.requirements) &&
            projectQuestion.requirements.length > 0 && (
              <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-4 space-y-2">
                <h3 className="text-sm font-bold text-slate-800">Requirements</h3>
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
                  {projectQuestion.requirements.map((req, index) => (
                    <li key={index}>{req}</li>
                  ))}
                </ul>
              </div>
            )}
        </section>
      )}

      {/* Repository Submission & Verification Card */}
      {projectQuestion && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-2.5">
            <FolderGit2 className="h-5 w-5 text-violet-600" />
            <h2 className="text-lg font-bold text-slate-900">
              Submit & Verify Repository
            </h2>
          </div>

          <form onSubmit={handleSubmitAndVerify} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="major-project-repo-url"
                className="block text-sm font-medium text-slate-700"
              >
                GitHub Repository URL
              </label>
              <input
                id="major-project-repo-url"
                type="url"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/username/your-major-project"
                disabled={verifying}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100 disabled:bg-slate-50"
              />
              <p className="text-xs text-slate-500">
                Submit your public GitHub repository containing the complete major project
                implementation.
              </p>
            </div>

            {submitError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {submitError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={verifying}
                className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" />
                {verifying ? "Verifying Repository..." : "Submit & Verify"}
              </button>

              {submittedRepoUrl && (
                <a
                  href={submittedRepoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 hover:underline"
                >
                  Open Submitted Repo <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </form>
        </section>
      )}

      {/* Backend Verification Response & Result Section */}
      {verificationResponse && (
        <section
          aria-live="polite"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {isPassed ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-600" />
              ) : isFailed ? (
                <XCircle className="h-6 w-6 text-rose-600" />
              ) : (
                <RefreshCw
                  className={`h-5 w-5 text-violet-600 ${
                    isPendingEvaluation || verifying
                      ? "animate-spin"
                      : ""
                  }`}
                />
              )}
              <h2 className="text-lg font-bold text-slate-900">
                Verification Result
              </h2>
            </div>

            {status && (
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${getStatusBadgeClasses(
                  status
                )}`}
              >
                {status}
              </span>
            )}
          </div>

          {/* Repository & Attempt Metadata */}
          {(verificationResponse.repositoryFullName ||
            verificationResponse.branch ||
            verificationResponse.commitSha ||
            verificationResponse.attemptsUsed != null) && (
            <dl className="grid grid-cols-1 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm sm:grid-cols-2">
              {verificationResponse.repositoryFullName && (
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Repository
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-800">
                    {verificationResponse.repositoryFullName}
                  </dd>
                </div>
              )}
              {verificationResponse.branch && (
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Branch
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-800">
                    {verificationResponse.branch}
                  </dd>
                </div>
              )}
              {verificationResponse.commitSha && (
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Commit
                  </dt>
                  <dd className="mt-0.5 font-mono text-xs text-slate-700">
                    {verificationResponse.commitSha}
                  </dd>
                </div>
              )}
              {verificationResponse.attemptsUsed != null && (
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Attempts
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-800">
                    {verificationResponse.attemptsUsed}
                    {verificationResponse.maxAttempts != null
                      ? ` / ${verificationResponse.maxAttempts}`
                      : ""}
                    {verificationResponse.attemptsRemaining != null
                      ? ` (${verificationResponse.attemptsRemaining} remaining)`
                      : ""}
                  </dd>
                </div>
              )}
            </dl>
          )}

          {/* Backend error message if present */}
          {verificationResponse.errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              {verificationResponse.errorMessage}
            </div>
          )}

          {/* Code Verification Summary from Backend */}
          {verification && (
            <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-800">
                  Code Check Summary
                </h3>
                <div className="flex items-center gap-2">
                  {typeof verification.passedCodeCheck === "boolean" && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        verification.passedCodeCheck
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {verification.passedCodeCheck ? "Code Check Passed" : "Code Check Rejected"}
                    </span>
                  )}
                  {verification.confidence != null && (
                    <span className="text-xs font-semibold text-slate-600">
                      Confidence: {Math.round(verification.confidence <= 1 ? verification.confidence * 100 : verification.confidence)}%
                    </span>
                  )}
                </div>
              </div>

              {verification.summary && (
                <p className="text-sm text-slate-700">{verification.summary}</p>
              )}

              {Array.isArray(verification.detectedConcepts) &&
                verification.detectedConcepts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {verification.detectedConcepts.map((concept, idx) => (
                      <span
                        key={idx}
                        className="rounded-full border border-violet-200 bg-white px-2.5 py-0.5 text-xs font-medium text-violet-700"
                      >
                        {concept}
                      </span>
                    ))}
                  </div>
                )}
            </div>
          )}

          {/* Final Evaluation Result from Backend */}
          {evaluation && (
            <div
              className={`rounded-xl border p-5 space-y-3 ${
                evaluation.passed
                  ? "border-emerald-200 bg-emerald-50"
                  : "border-rose-200 bg-rose-50"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  {evaluation.passed ? "Project Verified!" : "Verification Not Passed"}
                </h3>
                {evaluation.score != null && (
                  <span className="text-2xl font-black text-violet-700">
                    {evaluation.score}%
                  </span>
                )}
              </div>

              {Array.isArray(evaluation.feedback) && evaluation.feedback.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {evaluation.feedback.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Follow-up Verification Questions returned by Backend (if any) */}
          {!evaluation && followUpQuestions.length > 0 && (
            <form
              onSubmit={handleSubmitFollowUpAnswers}
              className="space-y-4 border-t border-slate-100 pt-4"
            >
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  Verification Questions
                </h3>
                <p className="text-xs text-slate-500">
                  Answer these questions based on your submitted repository to complete
                  verification.
                </p>
              </div>

              {followUpQuestions.map((q, index) => {
                const options = getOptions(q);
                return (
                  <div
                    key={q.id || index}
                    className="rounded-xl border border-slate-200 p-4 space-y-2.5"
                  >
                    <p className="text-sm font-semibold text-slate-800">
                      {index + 1}. {getQuestionText(q)}
                    </p>
                    {q.referencedFile && (
                      <p className="text-xs font-mono text-slate-500">
                        Referenced file: {q.referencedFile}
                      </p>
                    )}

                    {options?.length ? (
                      <div className="space-y-2">
                        {options.map(({ key, text }) => {
                          const selected = followUpAnswers[index] === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => updateFollowUpAnswer(index, key)}
                              className={`w-full rounded-lg border p-2.5 text-left text-sm cursor-pointer transition-colors ${
                                selected
                                  ? "border-violet-500 bg-violet-50 text-slate-900"
                                  : "border-slate-200 hover:border-violet-400"
                              }`}
                            >
                              <b>{key}.</b> {text}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <textarea
                        value={followUpAnswers[index] || ""}
                        onChange={(e) => updateFollowUpAnswer(index, e.target.value)}
                        rows={3}
                        placeholder="Write your answer..."
                        className="w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-800 outline-none focus:border-violet-500"
                      />
                    )}
                  </div>
                );
              })}

              {answersError && (
                <p className="text-sm font-medium text-rose-600">{answersError}</p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submittingAnswers}
                  className="rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                >
                  {submittingAnswers ? "Submitting Answers..." : "Submit Answers & Verify"}
                </button>
              </div>
            </form>
          )}

          {/* Queued status message when still processing */}
          {!evaluation &&
            followUpQuestions.length === 0 &&
            !verification &&
            !verificationResponse.errorMessage &&
            normalizedStatus === "QUEUED" && (
              <p className="text-sm text-slate-600">
                Your repository has been queued for verification. Waiting for backend
                response...
              </p>
            )}
        </section>
      )}
    </main>
  );
}
