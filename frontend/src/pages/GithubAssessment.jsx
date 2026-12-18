
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { API_BASE_URL } from '../../api/config';
import { apiFetch } from '../../api/auth';

export default function GithubAssessment() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const track = searchParams.get('track') || 'backend-development';
  const skillSlug = searchParams.get('skill') || 'spring-boot-rest';

  const [screen, setScreen] = useState('start');
  const [sessionId, setSessionId] = useState(null);

  const [questions, setQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selected, setSelected] = useState(null);
  const [answers, setAnswers] = useState([]);

  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const authHeaders = {
    'Content-Type': 'application/json',
  };

  // Start GitHub verification assessment
  async function startTest() {
    setLoading(true);
    setMessage('');
    setAnswers([]);
    setSelected(null);
    setCurrentIndex(0);
    setResult(null);

    try {
      const res = await apiFetch(
        `${API_BASE_URL}/api/github/verify/start`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            track,
            skillSlug,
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

      if (!data.success) {
        throw new Error(data.message || 'Could not start assessment');
      }

      setSessionId(data.sessionId);

      if (!data.questions || data.questions.length === 0) {
        throw new Error('No questions received from server');
      }

      setQuestions(data.questions);
      setScreen('test');

    } catch (err) {
      console.error('GitHub assessment start error:', err);
      setMessage(
        err.message || 'Failed to start GitHub assessment.'
      );
    } finally {
      setLoading(false);
    }
  }

  // Select an answer and save it locally
  function chooseOption(key) {
    if (selected !== null || loading) return;

    setSelected(key);
  }

  // Save answer and move to next question
  function nextQuestion() {
    if (selected === null) return;

    const updatedAnswers = [
      ...answers,
      selected,
    ];

    setAnswers(updatedAnswers);

    if (currentIndex === questions.length - 1) {
      submitTest(updatedAnswers);
    } else {
      setCurrentIndex((prev) => prev + 1);
      setSelected(null);
    }
  }

  // Submit all answers to backend
  async function submitTest(finalAnswers) {
    setLoading(true);
    setMessage('');

    try {
      const res = await apiFetch(
        `${API_BASE_URL}/api/github/verify/${sessionId}/submit`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            userAnswers: finalAnswers,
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

      if (!data.success) {
        throw new Error(data.message || 'Submission failed');
      }

      setResult(data);
      setScreen('result');

    } catch (err) {
      console.error('GitHub assessment submission error:', err);
      setMessage(
        err.message || 'Could not submit assessment.'
      );
    } finally {
      setLoading(false);
    }
  }

  const question = questions[currentIndex];

  const card =
    'bg-white rounded-2xl border border-purple-100 shadow-sm p-8 space-y-6';

  const button =
    'px-7 py-2.5 rounded-full bg-[#7056ED] hover:bg-[#5f44e2] text-white font-semibold text-sm cursor-pointer disabled:opacity-50';

  function optionStyle(key) {
    if (selected === null) {
      return 'border-slate-200 hover:border-[#7056ED]';
    }

    return key === selected
      ? 'bg-purple-50 border-[#7056ED]'
      : 'border-slate-200 opacity-50';
  }

  // START SCREEN
  if (screen === 'start') {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-xl">
          <div className={`${card} text-center`}>
            <div className="inline-flex items-center rounded-full bg-purple-50 px-3.5 py-1 text-xs font-semibold text-[#7056ED]">
              GitHub Skill Verification
            </div>

            <h1 className="text-3xl font-extrabold capitalize">
              GitHub Assessment
            </h1>

            <p className="text-slate-600">
              Answer the questions based on your GitHub repository
              and demonstrate your technical knowledge.
            </p>

            <p className="text-sm text-slate-500">
              Track: {track.replace(/-/g, ' ')}
            </p>

            <p className="text-sm text-slate-500">
              Skill: {skillSlug.replace(/-/g, ' ')}
            </p>

            {message && (
              <p className="text-sm text-red-500">{message}</p>
            )}

            <button
              onClick={startTest}
              disabled={loading}
              className={button}
            >
              {loading ? 'Starting...' : 'Start Assessment'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // TEST SCREEN
  if (screen === 'test' && question) {
    const options = question.options || {};

    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-xl">
          <div className={card}>
            <div className="flex justify-between text-sm font-bold">
              <span className="text-slate-500">
                Question {currentIndex + 1} of {questions.length}
              </span>

              <span className="text-[#7056ED]">
                GitHub Assessment
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#7056ED] rounded-full transition-all"
                style={{
                  width: `${((currentIndex + 1) / questions.length) * 100}%`,
                }}
              />
            </div>

            <h2 className="text-xl font-bold">
              {question.question || question.text}
            </h2>

            <div className="space-y-3">
              {Array.isArray(options)
                ? options.map((option, index) => {
                    const key =
                      typeof option === 'string'
                        ? String.fromCharCode(65 + index)
                        : option.key || option.id;

                    const label =
                      typeof option === 'string'
                        ? option
                        : option.text || option.label;

                    return (
                      <button
                        key={key}
                        disabled={selected !== null || loading}
                        onClick={() => chooseOption(key)}
                        className={`w-full text-left p-4 rounded-xl border cursor-pointer ${optionStyle(key)}`}
                      >
                        <b>{key}.</b> {label}
                      </button>
                    );
                  })
                : Object.entries(options).map(([key, label]) => (
                    <button
                      key={key}
                      disabled={selected !== null || loading}
                      onClick={() => chooseOption(key)}
                      className={`w-full text-left p-4 rounded-xl border cursor-pointer ${optionStyle(key)}`}
                    >
                      <b>{key}.</b> {label}
                    </button>
                  ))}
            </div>

            {message && (
              <p className="text-sm text-red-500">{message}</p>
            )}

            <button
              onClick={nextQuestion}
              disabled={selected === null || loading}
              className={`${button} w-full`}
            >
              {loading
                ? 'Submitting...'
                : currentIndex === questions.length - 1
                  ? 'Finish Assessment'
                  : 'Next Question'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // RESULT SCREEN
  if (screen === 'result' && result) {
    const evaluation = result.evaluation || {};

    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-xl">
          <div className={`${card} text-center`}>
            <h2 className="text-3xl font-extrabold">
              Assessment Completed!
            </h2>

            <div className="text-6xl font-black text-[#7056ED] my-4">
              {evaluation.score ?? 0}
            </div>

            <p className="text-slate-600">
              Your final assessment score
            </p>

            <div className="rounded-xl bg-purple-50 p-4">
              <p className="font-bold text-lg">
                {evaluation.passed ? '🎉 Passed!' : 'Keep Learning!'}
              </p>

              <p className="text-sm text-slate-600 mt-1">
                {evaluation.passed
                  ? 'You have successfully verified this skill.'
                  : 'You need more practice to master this skill.'}
              </p>
            </div>

            {evaluation.feedback?.length > 0 && (
              <div className="text-left space-y-2">
                <h3 className="font-bold">Feedback</h3>

                {evaluation.feedback.map((item, index) => (
                  <p key={index} className="text-sm text-slate-600">
                    • {item}
                  </p>
                ))}
              </div>
            )}

            <div className="flex justify-center gap-3 flex-wrap">
              <button
                onClick={() => navigate('/dashboard')}
                className={button}
              >
                Dashboard
              </button>

              <button
                onClick={() => navigate('/roadmap')}
                className="px-7 py-2.5 rounded-full bg-slate-100 font-semibold text-sm cursor-pointer hover:bg-slate-200"
              >
                View Roadmap
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
