
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { API_BASE_URL } from '../../api/config';
import { apiFetch } from '../../api/auth';

const POLL_INTERVAL_MS = 1500;
const MAX_START_POLLS = 30;
const MAX_SUBMIT_POLLS = 20;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getQuestionText = (q) => q?.question || q?.questionText || q?.text || '';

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

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const card =
    'bg-white rounded-2xl border border-purple-100 shadow-sm p-8 space-y-6';

  const button =
    'px-7 py-2.5 rounded-full bg-[#7056ED] hover:bg-[#5f44e2] text-white font-semibold text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

  const secondaryButton =
    'px-7 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm cursor-pointer disabled:opacity-50';

  // Poll async start request until questions are ready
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
        throw new Error(`HTTP ${res.status}`);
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

  // Poll async submission until evaluation finishes
  async function pollSessionStatus(id, runId) {
    for (let attempt = 0; attempt < MAX_SUBMIT_POLLS; attempt++) {
      const res = await apiFetch(
        `${API_BASE_URL}/github/verify/sessions/${encodeURIComponent(id)}/status`
      );

      if (res.status === 401) {
        navigate('/login');
        return;
      }

      if (!isActiveRun(runId)) return;

      if (res.ok) {
        const current = await res.json();
        if (!isActiveRun(runId)) return;
        if (current.evaluation) setEvaluation(current.evaluation);
        if (current.status) setAssessmentStatus(current.status);
        if (current.kafkaSynced) break;
      }

      await delay(POLL_INTERVAL_MS);
      if (!isActiveRun(runId)) return;
    }
  }

  // 1. Start GitHub Assessment
  async function startAssessment() {
    const runId = ++pollRunRef.current;
    setLoading(true);
    setMessage('');

    try {
      const payload = { track };
      if (skillId) payload.skillId = skillId;
      if (skillSlug) payload.skillSlug = skillSlug;
      if (topicOrMilestone) payload.topicOrMilestone = topicOrMilestone;

      const res = await apiFetch(
        `${API_BASE_URL}/github/verify/start`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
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

      // Create an empty answer for each question
      setAnswers(data.questions.map(() => ''));

      setCurrentQuestion(0);
      setEvaluation(null);
      setAssessmentStatus(data.status || '');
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

  // 2. Update current answer
  function updateAnswer(value) {
    setAnswers((prev) =>
      prev.map((answer, index) =>
        index === currentQuestion ? value : answer
      )
    );
  }

  // 3. Navigate between questions
  function previousQuestion() {
    if (currentQuestion > 0) {
      setCurrentQuestion((prev) => prev - 1);
    }
  }

  function nextQuestion() {
    if (!answers[currentQuestion]?.trim()) {
      setMessage('Please write your answer before continuing.');
      return;
    }

    setMessage('');

    if (currentQuestion < questions.length - 1) {
      setCurrentQuestion((prev) => prev + 1);
    } else {
      setScreen('review');
    }
  }

  // 4. Submit all answers together
  async function submitAssessment() {
    if (answers.some((answer) => !answer.trim())) {
      setMessage('Please answer all questions before submitting.');
      return;
    }

    setLoading(true);
    setMessage('');

    try {
      const res = await apiFetch(
        `${API_BASE_URL}/github/verify/${encodeURIComponent(sessionId)}/submit`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            userAnswers: answers,
          }),
        }
      );

      if (res.status === 401) {
        navigate('/login');
        return;
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();

      setEvaluation(data.evaluation || null);
      setAssessmentStatus(data.status || '');
      setScreen('result');

      const submitRunId = ++pollRunRef.current;
      if (!data.kafkaSynced && !data.evaluation) {
        pollSessionStatus(sessionId, submitRunId);
      }

    } catch (err) {
      console.error('GitHub assessment submission error:', err);
      setMessage(
        'Failed to submit assessment. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  const question = questions[currentQuestion];

  const progress =
    questions.length > 0
      ? ((currentQuestion + 1) / questions.length) * 100
      : 0;

  const allAnswered =
    answers.length > 0 &&
    answers.every((answer) => answer.trim().length > 0);

  const passed =
    evaluation?.passed ?? assessmentStatus === 'PASSED';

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
              Answer 3 short-answer questions based on your
              GitHub repository analysis.
            </p>

            <div className="bg-purple-50 rounded-xl p-4 text-left space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                Assessment Instructions
              </p>
              <ul className="text-sm text-slate-600 list-disc pl-5 space-y-1">
                <li>Answer all questions in your own words.</li>
                <li>You can revisit previous questions.</li>
                <li>All answers will be submitted together.</li>
                <li>Your repository will be evaluated by the backend.</li>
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

            {/* Progress Bar */}
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#7056ED] rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>

            {/* Question */}
            <div className="space-y-3">
              <span className="text-xs font-semibold text-[#7056ED] uppercase tracking-wide">
                Short Answer Question
              </span>

              <h2 className="text-xl font-bold text-slate-800 leading-relaxed">
                {getQuestionText(question)}
              </h2>
            </div>

            {/* Answer Input */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-slate-700">
                Your Answer
              </label>

              <textarea
                value={answers[currentQuestion] || ''}
                onChange={(e) => updateAnswer(e.target.value)}
                placeholder="Write your answer here..."
                rows={7}
                disabled={loading}
                className="w-full resize-y rounded-xl border border-slate-200 p-4 text-sm text-slate-700 outline-none focus:border-[#7056ED] focus:ring-2 focus:ring-purple-100 transition"
              />

              <p className="text-xs text-slate-400 text-right">
                {answers[currentQuestion]?.length || 0} characters
              </p>
            </div>

            {message && (
              <p className="text-sm text-red-500">{message}</p>
            )}

            {/* Navigation */}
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
              Your answers are saved automatically as you type.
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
                      className="text-xs font-semibold text-[#7056ED] hover:underline"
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
              Assessment Completed!
            </h1>

            <span
              className={`inline-flex mx-auto rounded-full px-4 py-1.5 text-sm font-bold ${
                passed
                  ? 'bg-emerald-50 text-emerald-600'
                  : 'bg-rose-50 text-rose-600'
              }`}
            >
              {passed ? 'PASSED' : 'NOT PASSED'}
            </span>

            <div className="py-4">
              <p className="text-sm text-slate-500">
                Your Assessment Score
              </p>

              <div className="text-5xl font-black text-[#7056ED] mt-2">
                {evaluation?.score ?? '--'}
                {evaluation?.score !== undefined ? '%' : ''}
              </div>
            </div>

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
              <button
                onClick={() => navigate(`/roadmap?track=${encodeURIComponent(track)}`)}
                className={button}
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
          </div>
        </div>
      </div>
    );
  }

  return null;
}
