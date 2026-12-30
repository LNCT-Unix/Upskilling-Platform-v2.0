import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";
import { apiFetch, clearAuthSession } from "../../api/auth";

const POLL_INTERVAL_MS = 1500;
const MAX_START_POLLS = 40;
const MAX_SUBMIT_POLLS = 40;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const questionText = (q) => q.question || q.questionText || q.text || "";

// Options can come as { A: "..." } or a plain list, so normalise both.
function getOptions(question) {
  const options = question.options;
  if (Array.isArray(options)) {
    return options.map((option, index) =>
      typeof option === "string"
        ? { key: String.fromCharCode(65 + index), text: option }
        : { key: String(option.key ?? option.id ?? index), text: option.text ?? option.label ?? option.value }
    );
  }
  if (options && typeof options === "object") {
    return Object.entries(options).map(([key, text]) => ({ key, text }));
  }
  return null;
}

export default function CodeVerification() {
  const { skillSlug: paramSlug } = useParams();
  const { state, search } = useLocation();
  const navigate = useNavigate();

  const param = decodeURIComponent(paramSlug || "");
  const looksLikeId = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(param);
  const hasExplicitSkillState = Boolean(state && ("skillId" in state || "skillSlug" in state));
  const skillId = state?.skillId || (!hasExplicitSkillState && looksLikeId ? param : "");
  const skillSlug = state?.skillSlug || (!hasExplicitSkillState && !looksLikeId ? param : "");
  const track = state?.track || new URLSearchParams(search).get("track") || "backend-development";
  const repoUrl = (state?.repoUrl || "").trim();
  const topic = (state?.stepTitle || state?.topicOrMilestone || skillSlug || param || skillId).slice(0, 200);
  const taskDescription = (state?.taskDescription || "").trim().slice(0, 2000);

  const [sessionId, setSessionId] = useState("");
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState(null);
  const [polling, setPolling] = useState(false);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");
  const startedRef = useRef(false);
  const mountedRef = useRef(true);
  const pollRunRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const call = useCallback(
    async (path, options = {}) => {
      const response = await apiFetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers: { "Content-Type": "application/json", Accept: "application/json", ...options.headers },
      });

      if (response.status === 401) {
        clearAuthSession();
        navigate("/login");
        return null;
      }

      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false) {
        throw new Error(data.message || data.error || `Request failed (${response.status})`);
      }
      return data;
    },
    [navigate]
  );

  const isActiveRun = useCallback((runId) => mountedRef.current && pollRunRef.current === runId, []);

  const pollRequestStatus = useCallback(
    async (requestId, runId) => {
      for (let attempt = 0; attempt < MAX_START_POLLS; attempt++) {
        await delay(POLL_INTERVAL_MS);
        if (!isActiveRun(runId)) return null;

        const current = await call(`/github/verify/requests/${encodeURIComponent(requestId)}/status`);
        if (!isActiveRun(runId) || !current) return null;

        if (current.kafkaSynced || (current.status && current.status !== "QUEUED")) {
          return current;
        }
      }
      throw new Error("Verification is taking longer than expected. Please retry.");
    },
    [call, isActiveRun]
  );

  const startTest = useCallback(async () => {
    const runId = ++pollRunRef.current;
    setLoading(true);
    setError("");
    setResult(null);
    setStatus(null);
    setQuestions([]);
    setSessionId("");
    try {
      const payload = { track, topicOrMilestone: topic };
      if (repoUrl) payload.repoUrl = repoUrl;
      if (skillId) payload.skillId = skillId;
      if (skillSlug) payload.skillSlug = skillSlug;
      if (taskDescription) payload.taskDescription = taskDescription;

      let data;
      try {
        data = await call("/github/verify/start", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      } catch (startErr) {
        const isMissingSkill =
          /skill not found/i.test(startErr.message || "") &&
          (payload.skillId || payload.skillSlug);
        if (!isMissingSkill) throw startErr;

        const retryPayload = { ...payload };
        delete retryPayload.skillId;
        delete retryPayload.skillSlug;
        data = await call("/github/verify/start", {
          method: "POST",
          body: JSON.stringify(retryPayload),
        });
      }
      if (!data || !isActiveRun(runId)) return;

      const hasQuestions = Array.isArray(data.questions) && data.questions.length > 0;
      if (!hasQuestions && data.status === "QUEUED" && data.requestId) {
        data = await pollRequestStatus(data.requestId, runId);
        if (!data || !isActiveRun(runId)) return;
      }

      if (data.status === "FAILED") {
        throw new Error(data.errorMessage || "GitHub verification failed.");
      }
      if (data.status === "CODE_REJECTED") {
        throw new Error(
          data.verification?.summary ||
            "Repository code did not pass the relevance check for this topic."
        );
      }

      const list = Array.isArray(data.questions) ? data.questions : [];
      if (!data.sessionId || list.length === 0) {
        throw new Error("No verification questions were generated for this repository.");
      }

      setSessionId(data.sessionId);
      setQuestions(list);
      setAnswers(new Array(list.length).fill(""));
    } catch (err) {
      if (isActiveRun(runId)) {
        setError(err.message || "Could not load the coding test.");
      }
    } finally {
      if (isActiveRun(runId)) {
        setLoading(false);
      }
    }
  }, [call, isActiveRun, pollRequestStatus, repoUrl, skillId, skillSlug, taskDescription, topic, track]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    startTest();
  }, [startTest]);

  // Wait for the Kafka event so the roadmap sees the updated skill status.
  const syncStatus = useCallback(
    async (id) => {
      const runId = ++pollRunRef.current;
      setPolling(true);
      try {
        for (let attempt = 0; attempt < MAX_SUBMIT_POLLS; attempt++) {
          await delay(POLL_INTERVAL_MS);
          if (!isActiveRun(runId)) return;

          const current = await call(`/github/verify/sessions/${encodeURIComponent(id)}/status`);
          if (!isActiveRun(runId) || !current) return;

          setStatus(current);
          if (current.errorMessage) setError(current.errorMessage);
          if (current.kafkaSynced && current.status !== "SUBMITTED") return;
        }
        if (isActiveRun(runId)) {
          setError("Verification is taking longer than expected. Please check back shortly.");
        }
      } catch (err) {
        if (isActiveRun(runId)) {
          setError(err.message || "Failed to fetch verification status.");
        }
      } finally {
        if (isActiveRun(runId)) {
          setPolling(false);
        }
      }
    },
    [call, isActiveRun]
  );

  const verifyCode = async () => {
    if (!sessionId || verifying) return;
    const userAnswers = answers.map((answer) => String(answer ?? "").trim());
    if (userAnswers.some((answer) => !answer)) {
      setError("Please answer every question before verifying.");
      return;
    }

    setVerifying(true);
    setError("");
    try {
      const data = await call(`/github/verify/${encodeURIComponent(sessionId)}/submit`, {
        method: "POST",
        body: JSON.stringify({ userAnswers }),
      });
      if (!data) return;
      setResult(data);
      if (!data.kafkaSynced && !data.evaluation) {
        await syncStatus(sessionId);
      }
    } catch (err) {
      setError(err.message || "Code verification failed.");
    } finally {
      setVerifying(false);
    }
  };

  const updateAnswer = (index, value) =>
    setAnswers((previous) => previous.map((answer, i) => (i === index ? value : answer)));

  const card = "rounded-2xl border border-violet-100 bg-white p-6 shadow-sm";
  const primaryBtn =
    "rounded-full bg-violet-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer";
  const secondaryBtn =
    "rounded-full bg-slate-100 px-6 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-200 cursor-pointer";

  const evaluation = status?.evaluation || result?.evaluation || {};
  const displayStatus = String(status?.status || result?.status || "").toUpperCase();
  const attemptsUsed = status?.attemptsUsed ?? result?.attemptsUsed;
  const maxAttempts = status?.maxAttempts ?? result?.maxAttempts;
  const attemptsRemaining = status?.attemptsRemaining ?? result?.attemptsRemaining;
  const isEvaluating = polling || (displayStatus === "SUBMITTED" && evaluation.passed == null);
  const passed = !isEvaluating && (evaluation.passed ?? displayStatus === "PASSED");
  const canRetry =
    !isEvaluating &&
    !passed &&
    displayStatus === "PENDING_QUIZ" &&
    (attemptsRemaining ?? 0) > 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/roadmap?track=${encodeURIComponent(track)}`)}
          className="text-sm font-semibold text-violet-700 hover:underline cursor-pointer"
        >
          ← Back to Roadmap
        </button>
        <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700">
          {state?.stepTitle || skillSlug || "Coding Test"}
        </span>
      </div>

      {loading && (
        <div className={`${card} text-center`}>
          <p className="text-sm font-semibold text-violet-700">Loading coding questions...</p>
        </div>
      )}

      {!loading && error && !questions.length && (
        <div className={`${card} space-y-4 text-center`}>
          <p className="text-sm font-semibold text-red-600">{error}</p>
          <div className="flex justify-center gap-3">
            <button type="button" onClick={startTest} className={primaryBtn}>
              Retry
            </button>
            <button
              type="button"
              onClick={() => navigate(`/roadmap?track=${encodeURIComponent(track)}`)}
              className={secondaryBtn}
            >
              Back to Roadmap
            </button>
          </div>
        </div>
      )}

      {!loading && result && (
        <div className={`${card} space-y-4 text-center`}>
          <span
            className={`inline-block rounded-full px-3.5 py-1 text-xs font-bold ${
              isEvaluating
                ? "bg-violet-100 text-violet-700"
                : passed
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-rose-100 text-rose-700"
            }`}
          >
            {isEvaluating
              ? "Evaluating..."
              : passed
                ? "Passed"
                : displayStatus === "FAILED"
                  ? "Not Passed"
                  : displayStatus || "Submitted"}
          </span>
          <h1 className="text-2xl font-extrabold text-slate-800">
            {isEvaluating ? "Evaluating Your Answers..." : "Code Verification Result"}
          </h1>
          {!isEvaluating && evaluation.score != null && (
            <p className="text-4xl font-black text-violet-600">{evaluation.score}%</p>
          )}
          {attemptsUsed != null && (
            <p className="text-xs font-medium text-slate-500">
              Attempt {attemptsUsed}
              {maxAttempts != null ? ` of ${maxAttempts}` : ""}
              {attemptsRemaining != null && !passed ? ` (${attemptsRemaining} remaining)` : ""}
            </p>
          )}
          {error && <p className="text-sm font-medium text-red-600">{error}</p>}
          {status?.skillStatus && (
            <p className="text-sm text-slate-600">
              Skill status: <span className="font-semibold">{status.skillStatus}</span>
            </p>
          )}
          {(evaluation.feedback || []).length > 0 && (
            <ul className="mx-auto max-w-md list-disc space-y-1 text-left text-sm text-slate-700">
              {evaluation.feedback.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {canRetry && (
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setStatus(null);
                  setError("");
                }}
                className={primaryBtn}
              >
                Try Again ({attemptsRemaining} left)
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate(`/roadmap?track=${encodeURIComponent(track)}`)}
              className={canRetry ? secondaryBtn : primaryBtn}
            >
              Back to Roadmap
            </button>
            {!canRetry && !isEvaluating && (
              <button type="button" onClick={startTest} className={secondaryBtn}>
                Retake Test
              </button>
            )}
          </div>
        </div>
      )}

      {!loading && !result && questions.length > 0 && (
        <>
          {questions.map((question, index) => {
            const options = getOptions(question);
            const isCode = /code/i.test(question.type || "");

            return (
              <div key={question.id || index} className={`${card} space-y-3`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-800">Question {index + 1}</p>
                  {question.type && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold uppercase text-slate-500">
                      {question.type}
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-wrap text-sm text-slate-700">{questionText(question)}</p>
                {question.referencedFile && (
                  <p className="text-xs font-mono text-slate-500">
                    Referenced file: {question.referencedFile}
                  </p>
                )}

                {options?.length ? (
                  <div className="space-y-2">
                    {options.map(({ key, text }) => {
                      const selected = answers[index] === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => updateAnswer(index, key)}
                          className={`w-full rounded-xl border p-3 text-left text-sm cursor-pointer transition-colors ${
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
                    value={answers[index] || ""}
                    onChange={(event) => updateAnswer(index, event.target.value)}
                    rows={isCode ? 8 : 3}
                    placeholder={isCode ? "Write your code here..." : "Type your answer..."}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-sm text-slate-800 outline-none focus:border-violet-500"
                  />
                )}
              </div>
            );
          })}

          {error && <p className="text-sm font-medium text-red-600">{error}</p>}

          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={() => navigate(`/roadmap?track=${encodeURIComponent(track)}`)}
              className={secondaryBtn}
            >
              Back to Roadmap
            </button>
            <button type="button" onClick={verifyCode} disabled={verifying} className={primaryBtn}>
              {verifying ? "Verifying..." : "Verify Code"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
