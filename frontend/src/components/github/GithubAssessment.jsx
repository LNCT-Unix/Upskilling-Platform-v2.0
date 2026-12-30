import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { API_BASE_URL } from '../../api/config';
import { apiFetch } from '../../api/auth';

const POLL_INTERVAL_MS = 1500;
const MAX_START_POLLS = 40;
const MAX_SUBMIT_POLLS = 40;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getQuestionText = (q) => q?.question || q?.questionText || q?.text || '';

function getOptions(question) {
  const options = question?.options;
  if (Array.isArray(options) && options.length > 0) {
    return options.map((option, index) =>
      typeof option === 'string'
        ? { key: String.fromCharCode(65 + index), text: option }
        : {
            key: String(option.key ?? option.id ?? index),
            text: option.text ?? option.label ?? option.value,
          }
    );
  }
  if (options && typeof options === 'object' && !Array.isArray(options)) {
    const entries = Object.entries(options);
    if (entries.length > 0) {
      return entries.map(([key, text]) => ({ key, text }));
    }
  }
  return null;
}

function getTypeLabel(question, hasOptions) {
  if (hasOptions || question?.type === 'mcq') return 'Multiple Choice Question';
  if (question?.type === 'coding') return 'Coding Question';
  return 'Short Answer Question';
}

export default function GitHubAssessment() {
  const navigate = useNavigate();
  const { skillSlug: paramSlug } = useParams();
  const { state } = useLocation();
  const [searchParams] = useSearchParams();

  const decodedParam = decodeURIComponent(paramSlug || '');
  const looksLikeId = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(decodedParam);

  const track =
    state?.track ||
    searchParams.get('track') ||
    'backend-development';
  const skillId =
    state?.skillId ||
    searchParams.get('skillId') ||
    (looksLikeId ? decodedParam : '');
  const skillSlug =
    state?.skillSlug ||
    searchParams.get('skillSlug') ||
    searchParams.get('skill') ||
    (looksLikeId ? '' : decodedParam);
  const topicOrMilestone =
    state?.stepTitle ||
    state?.topicOrMilestone ||
    skillSlug ||
    skillId;

  const mountedRef = useRef(true);
  const pollRunRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isActiveRun = (runId) =>
    mountedRef.current && pollRunRef.current === runId;

  // Screens: start | test | review | result
  const [screen, setScreen] = useState('start');

  const [sessionId, setSessionId] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState(0);

  const [evaluation, setEvaluation] = useState(null);
  const [assessmentStatus, setAssessmentStatus] = useState('');
  const [attemptInfo, setAttemptInfo] = useState({
    attemptsUsed: null,
    maxAttempts: null,
    attemptsRemaining: null,
  });
  const [polling, setPolling] = useState(false);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const card =
    'bg-white rounded-2xl border border-purple-100 shadow-sm p-8 space-y-6';

  const button =
    'px-7 py-2.5 rounded-full bg-[#7056ED] hover:bg-[#5f44e2] text-white font-semibold text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

  const secondaryButton =
    'px-7 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm cursor-pointer disabled:opacity-50';

  function updateAttemptInfo(data) {
    if (!data) return;
    setAttemptInfo((prev) => ({
      attemptsUsed: data.attemptsUsed ?? prev.attemptsUsed,
      maxAttempts: data.maxAttempts ?? prev.maxAttempts,
      attemptsRemaining: data.attemptsRemaining ?? prev.attemptsRemaining,
    }));
  }

  async function pollStartStatus(requestId, runId) {
    for (let attempt = 0; attempt < MAX_START_POLLS; attempt++) {
      await delay(POLL_INTERVAL_MS);
      if (!isActiveRun(runId)) return null;

      const res = await apiFetch(
        `${API_BASE_URL}/github/verify/requests/${encodeURIComponent(requestId)}/status`
      );

      if (res.status === 401) {
        navigate('/login');
        return null;
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || errData.error || `HTTP ${res.status}`);
      }

      const current = await res.json();
      if (!isActiveRun(runId)) return null;

      if (
        current.kafkaSynced ||
        (current.status && current.status !== 'QUEUED')
      ) {
        return current;
      }
    }
    throw new Error('Assessment is taking longer than expected. Please retry.');
  }

  async function pollSessionStatus(id, runId) {
    setPolling(true);
    try {
      for (let attempt = 0; attempt < MAX_SUBMIT_POLLS; attempt++) {
        await delay(POLL_INTERVAL_MS);
        if (!isActiveRun(runId)) return;

        const res = await apiFetch(
          `${API_BASE_URL}/github/verify/sessions/${encodeURIComponent(id)}/status`
        );

        if (res.status === 401) {
          navigate('/login');
          return;
        }

        if (!isActiveRun(runId)) return;

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setMessage(errData.message || errData.error || `Failed to fetch status (HTTP ${res.status}).`);
          return;
        }

        const current = await res.json();
        if (!isActiveRun(runId)) return;

        updateAttemptInfo(current);
        if (current.evaluation) setEvaluation(current.evaluation);
        if (current.status) setAssessmentStatus(current.status);
        if (current.errorMessage) setMessage(current.errorMessage);

        if (current.kafkaSynced && current.status !== 'SUBMITTED') {
          return;
        }
      }

      if (isActiveRun(runId)) {
        setMessage('Evaluation is taking longer than expected. Please check back shortly.');
      }
    } catch (err) {
      if (isActiveRun(runId)) {
        setMessage(err.message || 'Unable to check evaluation status.');
      }
    } finally {
      if (isActiveRun(runId)) {
        setPolling(false);
      }
    }
  }

  async function startAssessment() {
    const runId = ++pollRunRef.current;
    setLoading(true);
    setMessage('');

    try {
      const payload = { track };
      if (skillId) payload.skillId = skillId;
      if (skillSlug) payload.skillSlug = skillSlug;
      if (topicOrMilestone) payload.topicOrMilestone = topicOrMilestone;

      const res = await apiFetch(`${API_BASE_URL}/github/verify/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.status === 401) {
        navigate('/login');
        return;
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || errData.error || `HTTP ${res.status}`);
      }

      let data = await res.json();
      if (!isActiveRun(runId)) return;

      const hasQuestions =
        Array.isArray(data.questions) && data.questions.length > 0;
      if (!hasQuestions && data.status === 'QUEUED' && data.requestId) {
        data = await pollStartStatus(data.requestId, runId);
        if (!data || !isActiveRun(runId)) return;
      }

      if (data.status === 'FAILED') {
        throw new Error(data.errorMessage || 'GitHub verification failed.');
      }
      if (data.status === 'CODE_REJECTED') {
        throw new Error(
          data.verification?.summary ||
            'Repository code did not pass the relevance check for this topic.'
        );
      }

      if (!data.sessionId) {
        throw new Error('Session ID not received from backend.');
      }

      if (!Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error('No assessment questions received.');
      }

      setSessionId(data.sessionId);
      setQuestions(data.questions);
      setAnswers(data.questions.map(() => ''));
      setCurrentQuestion(0);
      setEvaluation(null);
      setAssessmentStatus(data.status || '');
      updateAttemptInfo(data);
      setScreen('test');
    } catch (err) {
      if (isActiveRun(runId)) {
        console.error('GitHub assessment start error:', err);
        setMessage(
          err.message ||
            'Unable to start assessment. Please check your backend connection.'
        );
      }
    } finally {
      if (isActiveRun(runId)) {
        setLoading(false);
      }
    }
  }

  function updateAnswer(value) {
    setAnswers((prev) =>
      prev.map((answer, index) => (index === currentQuestion ? value : answer))
    );
  }

  function previousQuestion() {
    if (currentQuestion > 0) {
      setMessage('');
      setCurrentQuestion((prev) => prev - 1);
    }
  }

  function nextQuestion() {
    if (!answers[currentQuestion]?.trim()) {
      setMessage('Please provide your answer before continuing.');
      return;
    }

    setMessage('');

    if (currentQuestion < questions.length - 1) {
      setCurrentQuestion((prev) => prev + 1);
    } else {
      setScreen('review');
    }
  }

  async function submitAssessment() {
    if (answers.some((answer) => !answer.trim())) {
      setMessage('Please answer all questions before submitting.');
      return;
    }

    const runId = ++pollRunRef.current;
    setLoading(true);
    setMessage('');

    try {
      const res = await apiFetch(
        `${API_BASE_URL}/github/verify/${encodeURIComponent(sessionId)}/submit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userAnswers: answers }),
        }
      );

      if (res.status === 401) {
        navigate('/login');
        return;
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || errData.error || `HTTP ${res.status}`);
      }

      const data = await res.json();
      if (!isActiveRun(runId)) return;

      updateAttemptInfo(data);
      setEvaluation(data.evaluation || null);
      setAssessmentStatus(data.status || 'SUBMITTED');
      setScreen('result');

      if (!data.kafkaSynced && !data.evaluation) {
        await pollSessionStatus(sessionId, runId);
      }
    } catch (err) {
      if (isActiveRun(runId)) {
        console.error('GitHub assessment submission error:', err);
        setMessage(err.message || 'Failed to submit assessment. Please try again.');
      }
    } finally {
      if (isActiveRun(runId)) {
        setLoading(false);
      }
    }
  }

  function retryCurrentSession() {
    setMessage('');
    setEvaluation(null);
    setCurrentQuestion(0);
    setScreen('test');
  }

  const question = questions[currentQuestion];
  const currentOptions = getOptions(question);
  const isCodingQuestion = question?.type === 'coding';

  const progress =
    questions.length > 0
      ? ((currentQuestion + 1) / questions.length) * 100
      : 0;

  const allAnswered =
    answers.length > 0 &&
    answers.every((answer) => answer.trim().length > 0);

  const normalizedStatus = String(assessmentStatus || '').toUpperCase();
  const isEvaluating =
    polling || (normalizedStatus === 'SUBMITTED' && !evaluation);
  const isErrorState =
    !isEvaluating && normalizedStatus === 'FAILED' && !evaluation;
  const passed =
    !isEvaluating && (evaluation?.passed ?? normalizedStatus === 'PASSED');
  const canRetry =
    !isEvaluating &&
    !passed &&
    normalizedStatus === 'PENDING_QUIZ' &&
    (attemptInfo.attemptsRemaining ?? 0) > 0;

  // ---------------- START SCREEN ----------------

  if (screen === 'start') {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-xl">
          <div className={`${card} text-center`}>
            <div className="mx-auto flex items-center justify-center w-16 h-16 rounded-2xl bg-purple-50 text-[#7056ED] text-3xl">
              <i className="fa-brands fa-github" />
            </div>

            <span className="inline-flex mx-auto rounded-full bg-purple-50 px-3.5 py-1 text-xs font-semibold text-[#7056ED]">
              GitHub Repository Verification
            </span>

            <h1 className="text-3xl font-extrabold">
              Repository Assessment
            </h1>

            <p className="text-slate-600">
              Answer 3 questions generated from your GitHub repository analysis.
            </p>

            <div className="bg-purple-50 rounded-xl p-4 text-left space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                Assessment Instructions
              </p>
              <ul className="text-sm text-slate-600 list-disc pl-5 space-y-1">
                <li>Answer all questions based on your repository code.</li>
                <li>You can revisit previous questions before submitting.</li>
                <li>All answers will be submitted together.</li>
                <li>You have up to 3 attempts per verification session.</li>
              </ul>
            </div>

            {message && (
              <p className="text-sm text-red-500">{message}</p>
            )}

            <button
              onClick={startAssessment}
              disabled={loading}
              className={button}
            >
              {loading ? 'Loading Questions...' : 'Start Assessment'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------------- TEST SCREEN ----------------

  if (screen === 'test' && question) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-xl">
          <div className={card}>
            <div className="flex justify-between items-center text-sm font-bold">
              <span className="text-slate-500">
                Question {currentQuestion + 1} of {questions.length}
              </span>
              <span className="text-[#7056ED]">
                GitHub Assessment
              </span>
            </div>

            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#7056ED] rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>

            <div className="space-y-3">
              <span className="text-xs font-semibold text-[#7056ED] uppercase tracking-wide">
                {getTypeLabel(question, Boolean(currentOptions))}
              </span>

              <h2 className="text-xl font-bold text-slate-800 leading-relaxed whitespace-pre-wrap">
                {getQuestionText(question)}
              </h2>

              {question.referencedFile && (
                <p className="text-xs font-mono text-slate-500">
                  Referenced file: {question.referencedFile}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-semibold text-slate-700">
                Your Answer
              </label>

              {currentOptions ? (
                <div className="space-y-2">
                  {currentOptions.map(({ key, text }) => {
                    const selected = answers[currentQuestion] === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={loading}
                        onClick={() => updateAnswer(key)}
                        className={`w-full rounded-xl border p-3 text-left text-sm cursor-pointer transition-colors ${
                          selected
                            ? 'border-[#7056ED] bg-purple-50 text-slate-900'
                            : 'border-slate-200 hover:border-[#7056ED]'
                        }`}
                      >
                        <b>{key}.</b> {text}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <>
                  <textarea
                    value={answers[currentQuestion] || ''}
                    onChange={(e) => updateAnswer(e.target.value)}
                    placeholder={
                      isCodingQuestion
                        ? 'Write your code here...'
                        : 'Write your answer here...'
                    }
                    rows={isCodingQuestion ? 9 : 7}
                    disabled={loading}
                    className={`w-full resize-y rounded-xl border border-slate-200 p-4 text-sm text-slate-700 outline-none focus:border-[#7056ED] focus:ring-2 focus:ring-purple-100 transition ${
                      isCodingQuestion ? 'font-mono bg-slate-50' : ''
                    }`}
                  />
                  <p className="text-xs text-slate-400 text-right">
                    {answers[currentQuestion]?.length || 0} characters
                  </p>
                </>
              )}
            </div>

            {message && (
              <p className="text-sm text-red-500">{message}</p>
            )}

            <div className="flex items-center justify-between gap-3">
              <button
                onClick={previousQuestion}
                disabled={currentQuestion === 0 || loading}
                className={secondaryButton}
              >
                ← Previous
              </button>

              <button
                onClick={nextQuestion}
                disabled={loading}
                className={button}
              >
                {currentQuestion === questions.length - 1
                  ? 'Review Answers →'
                  : 'Next Question →'}
              </button>
            </div>

            <p className="text-center text-xs text-slate-400">
              Your answers are kept while you move between questions.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ---------------- REVIEW SCREEN ----------------

  if (screen === 'review') {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-xl">
          <div className={card}>
            <h1 className="text-2xl font-extrabold">
              Review Your Answers
            </h1>

            <p className="text-sm text-slate-500">
              Review all your answers before final submission.
            </p>

            <div className="space-y-4">
              {questions.map((q, index) => (
                <div
                  key={q.id || index}
                  className="rounded-xl border border-purple-100 p-4 space-y-2"
                >
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold text-[#7056ED]">
                      QUESTION {index + 1}
                    </span>

                    <button
                      onClick={() => {
                        setCurrentQuestion(index);
                        setMessage('');
                        setScreen('test');
                      }}
                      className="text-xs font-semibold text-[#7056ED] hover:underline cursor-pointer"
                    >
                      Edit Answer
                    </button>
                  </div>

                  <p className="text-sm font-semibold text-slate-800">
                    {getQuestionText(q)}
                  </p>

                  <p className="text-sm text-slate-600 whitespace-pre-wrap">
                    {answers[index] || 'Not answered'}
                  </p>
                </div>
              ))}
            </div>

            {message && (
              <p className="text-sm text-red-500">{message}</p>
            )}

            <div className="flex justify-between gap-3">
              <button
                onClick={() => {
                  setCurrentQuestion(questions.length - 1);
                  setScreen('test');
                }}
                disabled={loading}
                className={secondaryButton}
              >
                ← Back
              </button>

              <button
                onClick={submitAssessment}
                disabled={loading || !allAnswered}
                className={button}
              >
                {loading ? 'Submitting...' : 'Submit All Answers'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------- RESULT SCREEN ----------------

  if (screen === 'result') {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-xl">
          <div className={`${card} text-center`}>
            {isEvaluating ? (
              <>
                <div className="mx-auto flex items-center justify-center w-16 h-16 rounded-full bg-purple-50 text-[#7056ED]">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#7056ED] border-t-transparent" />
                </div>

                <h1 className="text-2xl font-extrabold">
                  Evaluating Your Answers...
                </h1>

                <p className="text-sm text-slate-500">
                  Your submission is being graded. This usually takes a few seconds.
                </p>
              </>
            ) : (
              <>
                <div
                  className={`mx-auto flex items-center justify-center w-16 h-16 rounded-full text-3xl ${
                    passed
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-rose-50 text-rose-600'
                  }`}
                >
                  {passed ? '✓' : '✕'}
                </div>

                <h1 className="text-3xl font-extrabold">
                  {isErrorState ? 'Evaluation Failed' : 'Assessment Completed!'}
                </h1>

                <span
                  className={`inline-flex mx-auto rounded-full px-4 py-1.5 text-sm font-bold ${
                    passed
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-rose-50 text-rose-600'
                  }`}
                >
                  {passed ? 'PASSED' : isErrorState ? 'FAILED' : 'NOT PASSED'}
                </span>

                {!isErrorState && (
                  <div className="py-4">
                    <p className="text-sm text-slate-500">
                      Your Assessment Score
                    </p>

                    <div className="text-5xl font-black text-[#7056ED] mt-2">
                      {evaluation?.score ?? '--'}
                      {evaluation?.score !== undefined ? '%' : ''}
                    </div>
                  </div>
                )}

                {attemptInfo.attemptsUsed != null && (
                  <p className="text-xs font-medium text-slate-500">
                    Attempt {attemptInfo.attemptsUsed}
                    {attemptInfo.maxAttempts != null ? ` of ${attemptInfo.maxAttempts}` : ''}
                    {attemptInfo.attemptsRemaining != null && !passed
                      ? ` (${attemptInfo.attemptsRemaining} remaining)`
                      : ''}
                  </p>
                )}

                {message && (
                  <p className="text-sm text-red-500">{message}</p>
                )}

                {evaluation?.feedback && (
                  <div className="rounded-xl bg-purple-50 p-4 text-left space-y-2">
                    <p className="font-bold text-sm text-slate-800">
                      Feedback
                    </p>

                    {Array.isArray(evaluation.feedback) ? (
                      <ul className="list-disc pl-5 text-sm text-slate-600 space-y-1">
                        {evaluation.feedback.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-slate-600">
                        {evaluation.feedback}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap justify-center gap-3">
                  {canRetry && (
                    <button
                      onClick={retryCurrentSession}
                      className={button}
                    >
                      Try Again ({attemptInfo.attemptsRemaining} left)
                    </button>
                  )}

                  <button
                    onClick={() => navigate(`/roadmap?track=${encodeURIComponent(track)}`)}
                    className={canRetry ? secondaryButton : button}
                  >
                    View Roadmap
                  </button>

                  <button
                    onClick={() => navigate('/dashboard')}
                    className={secondaryButton}
                  >
                    Dashboard
                  </button>

                  <button
                    onClick={() => navigate('/skills')}
                    className={secondaryButton}
                  >
                    Skill Graph
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
