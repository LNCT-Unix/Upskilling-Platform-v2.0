
import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";

import { API_BASE_URL } from "../../api/config";
import { apiFetch } from "../../api/auth";

import ProblemPanel from "./ProblemPanel";
import CodeEditor from "./CodeEditor";
import SubmissionResult from "./SubmissionResult";

function CodingWorkspace({ track = "" }) {
  const { skillId } = useParams();

  const [questions, setQuestions] = useState([]);
  const [selectedQuestion, setSelectedQuestion] = useState(null);

  const [loadingQuestions, setLoadingQuestions] = useState(true);
  const [questionError, setQuestionError] = useState("");

  // Editor states
  const [language, setLanguage] = useState("java");
  const [code, setCode] = useState("");

  // Output states
  const [activeTab] = useState("output");
  const [result] = useState(null);
  const [loading] = useState(false);
  const [error] = useState(null);

  // Use route skillId if track prop is not provided
  const selectedTrack = track || skillId || "";

  // Fetch questions from backend
  const fetchQuestions = useCallback(async (signal) => {
    try {
      setLoadingQuestions(true);
      setQuestionError("");

      const API_ROOT = API_BASE_URL.replace(/\/+$/, "");

      // Support both absolute backend URL and relative Vite proxy URL
      const endpoint = /^https?:\/\//i.test(API_ROOT)
        ? `${API_ROOT}/api/roadmap/questions`
        : `${API_ROOT}/roadmap/questions`;

      const url = new URL(endpoint, window.location.origin);

      if (selectedTrack) {
        url.searchParams.set("track", selectedTrack);
      }

      const response = await apiFetch(url.toString(), {
        method: "GET",
        signal,
        headers: {
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        throw new Error(
          `Unable to fetch questions. Server returned ${response.status}.`
        );
      }

      const data = await response.json();

      if (!Array.isArray(data)) {
        throw new Error(
          "Invalid questions response received from server."
        );
      }

      setQuestions(data);

      setSelectedQuestion((current) => {
        if (!current) {
          return data[0] ?? null;
        }

        return (
          data.find(
            (question) =>
              question.questionId === current.questionId
          ) ?? data[0] ?? null
        );
      });
    } catch (err) {
      if (err.name !== "AbortError") {
        setQuestionError(
          err.message || "Something went wrong."
        );
      }
    } finally {
      if (!signal.aborted) {
        setLoadingQuestions(false);
      }
    }
  }, [selectedTrack]);

  // Fetch questions when component loads or skill changes
  useEffect(() => {
    const controller = new AbortController();

    fetchQuestions(controller.signal);

    return () => {
      controller.abort();
    };
  }, [fetchQuestions]);

  // Select a question
  const handleQuestionSelect = (question) => {
    setSelectedQuestion(question);
    setCode("");
  };

  // Retry fetching questions
  const handleRetry = () => {
    const controller = new AbortController();
    fetchQuestions(controller.signal);
  };

  return (
    <div className="flex h-screen min-h-0 flex-col overflow-hidden bg-slate-50">

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-[40%_60%]">

        {/* LEFT SIDE: Problem Description */}
        <div className="min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <ProblemPanel
            questions={questions}
            selectedQuestion={selectedQuestion}
            onSelectQuestion={handleQuestionSelect}
            loading={loadingQuestions}
            error={questionError}
            onRetry={handleRetry}
          />
        </div>

        {/* RIGHT SIDE: Code Editor + Output */}
        <div className="flex min-h-0 flex-col gap-3 overflow-hidden">

          {/* Code Editor */}
          <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <CodeEditor
              language={language}
              setLanguage={setLanguage}
              code={code}
              setCode={setCode}
            />
          </div>

          {/* Output Panel */}
          <div className="flex min-h-0 flex-[0.6] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

            <div className="border-b border-slate-200 px-4">
              <span className="inline-block border-b-2 border-violet-600 py-3 text-sm font-medium text-violet-700">
                Output
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <SubmissionResult
                result={result}
                loading={loading}
                error={error}
              />
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}

export default CodingWorkspace;
