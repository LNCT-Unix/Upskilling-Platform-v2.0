import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import logo from '../../assets/octobyte-logo.jpeg';
import { API_BASE_URL } from '../../api/config';
import { apiFetch } from '../../api/auth';

export default function Assessment() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const track = searchParams.get('track') || 'backend-development';
  const selectedSkillId = searchParams.get('skillId');
  const selectedSkillSlug = searchParams.get('skill');
  const selectedSkillName = searchParams.get('skillName');

  const [screen, setScreen] = useState('start'); // start | test | result
  const [stepData, setStepData] = useState(null); // current step (question, total, etc.)
  const [selected, setSelected] = useState(null);
  const [answerResult, setAnswerResult] = useState(null); // feedback after submission
  const [correct, setCorrect] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  // Redirect skill-specific tests to MilestoneAssessment
  useEffect(() => {
    const skillIdentifier = selectedSkillId || selectedSkillSlug;
    if (skillIdentifier) {
      navigate(`/milestone-assessment/${encodeURIComponent(skillIdentifier)}`, { replace: true });
    }
  }, [selectedSkillId, selectedSkillSlug, navigate]);

  const authHeaders = {
    'Content-Type': 'application/json',
  };

  // 1. Start Assessment (GET /api/tracks/{trackSlug}/assessment/start)
  async function startTest() {
    setLoading(true);
    setMessage('Loading questions...');
    setCorrect(0);
    setWrong(0);
    setSelected(null);
    setAnswerResult(null);

    try {
      const res = await apiFetch(`${API_BASE_URL}/tracks/${track}/assessment/start`, {
        method: 'GET',
        headers: authHeaders,
      });

      if (res.status === 401) {
        navigate('/login');
        return;
      }

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json();
      if (data.completed) {
        localStorage.setItem("assessment_completed", "true");
        setScreen('result');
      } else {
        setStepData(data);
        setScreen('test');
      }
      setMessage('');
    } catch (err) {
      console.error('API error:', err);
      setMessage('Failed to start test. Please check backend connection.');
    } finally {
      setLoading(false);
    }
  }

  // 2. Submit Answer (POST /api/tracks/{trackSlug}/assessment/answers)
  async function chooseOption(key) {
    if (selected || loading) return;
    setSelected(key);
    setMessage('');
    setLoading(true);

    try {
      const res = await apiFetch(`${API_BASE_URL}/tracks/${track}/assessment/answers`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          questionId: stepData.question.id,
          selectedAnswer: key,
          difficulty: stepData.question.difficulty || 'BEGINNER',
        }),
      });

      if (res.status === 401) {
        navigate('/login');
        return;
      }

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const result = await res.json();
      setAnswerResult(result);

      if (result.correct) {
        setCorrect((prev) => prev + 1);
      } else {
        setWrong((prev) => prev + 1);
      }
    } catch (err) {
      console.error('Submit answer error:', err);
      setSelected(null);
      setMessage('Could not evaluate answer. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  // 3. Move to next question or show results
  function nextQuestion() {
    if (!answerResult) return;

    if (answerResult.next?.completed || stepData.questionNumber === stepData.totalQuestions) {
      const finalScore = answerResult.next?.score ?? score;
      localStorage.setItem("assessment_completed", "true");
      localStorage.setItem("last_test_score", String(finalScore));
      setScreen('result');
    } else {
      setStepData(answerResult.next);
      setSelected(null);
      setAnswerResult(null);
    }
  }

  const question = stepData?.question;
  const score = correct - wrong;

  function optionStyle(key) {
    if (!selected) return 'border-slate-200 hover:border-[#7056ED]';
    if (!answerResult) {
      return key === selected
        ? 'bg-purple-50 border-[#7056ED]'
        : 'border-slate-200 opacity-50';
    }
    if (answerResult && key === answerResult.correctAnswer) return 'bg-emerald-50 border-emerald-500';
    if (key === selected && !answerResult.correct) return 'bg-rose-50 border-rose-500';
    return 'border-slate-200 opacity-50';
  }

  const card = 'bg-white rounded-2xl border border-purple-100 shadow-sm p-8 space-y-6';
  const button = 'px-7 py-2.5 rounded-full bg-[#7056ED] hover:bg-[#5f44e2] text-white font-semibold text-sm cursor-pointer disabled:opacity-50';

  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <div className="w-full max-w-xl">
        {/* START SCREEN */}
        {screen === 'start' && (
          <div className={`${card} text-center`}>
            {selectedSkillName && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 px-3.5 py-1 text-xs font-semibold text-[#7056ED]">
                Skill Assessment Mode
              </div>
            )}
            <h1 className="text-3xl font-extrabold capitalize">
              {selectedSkillName ? `${selectedSkillName} Quick Test` : `${track.replace(/-/g, ' ')} Assessment`}
            </h1>
            <p className="text-slate-600">
              {selectedSkillName
                ? `Evaluate your knowledge and verify your mastery in ${selectedSkillName}.`
                : 'Correct = +1, Wrong = -1'}
            </p>
            {message && <p className="text-sm text-red-500">{message}</p>}
            <button onClick={startTest} disabled={loading} className={button}>
              {loading ? 'Starting...' : 'Start Test'}
            </button>
          </div>
        )}

        {/* TEST SCREEN */}
        {screen === 'test' && question && (
          <div className={card}>
            <div className="flex justify-between text-sm font-bold">
              <span className="text-slate-500">Question {stepData.questionNumber} of {stepData.totalQuestions}</span>
              <span className="text-[#7056ED]">Score: {score}</span>
            </div>

            <h2 className="text-xl font-bold">{question.text}</h2>

            <div className="space-y-3">
              {question.options &&
                Object.entries(question.options).map(([key, text]) => (
                  <button
                    key={key}
                    disabled={selected !== null}
                    onClick={() => chooseOption(key)}
                    className={`w-full text-left p-4 rounded-xl border cursor-pointer ${optionStyle(key)}`}
                  >
                    <b>{key}.</b> {text}
                  </button>
                ))}
            </div>

            {message && <p className="text-sm text-red-500">{message}</p>}

            {answerResult && (
              <div className="p-4 rounded-xl bg-purple-50 text-sm">
                <p className="font-bold">{answerResult.correct ? '✅ Correct!' : '❌ Wrong!'}</p>
                <p className="text-slate-600 mt-1">{answerResult.explanation}</p>
              </div>
            )}

            <div className="flex justify-end">
              <button
                onClick={nextQuestion}
                disabled={!answerResult || loading}
                className={button}
              >
                {stepData.questionNumber === stepData.totalQuestions ? 'Finish' : 'Next'}
              </button>
            </div>
          </div>
        )}

        {/* RESULT SCREEN */}
        {screen === 'result' && (
          <div className={`${card} text-center`}>
            <h2 className="text-3xl font-extrabold">Your Results</h2>
            <div className="text-5xl font-black text-[#7056ED] my-4">{score}</div>
            <p className="text-slate-600 mb-6">Correct: {correct} | Wrong: {wrong}</p>
            <div className="flex justify-center gap-3">
              <button onClick={() => navigate('/roadmap')} className={button}>
                View Roadmap
              </button>
              <button onClick={() => navigate('/dashboard')} className="px-7 py-2.5 rounded-full bg-slate-100 font-semibold text-sm cursor-pointer hover:bg-slate-200">
                Dashboard
              </button>
              <button onClick={() => navigate('/skills')} className="px-7 py-2.5 rounded-full bg-slate-100 font-semibold text-sm cursor-pointer hover:bg-slate-200">
                Skill Graph
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}