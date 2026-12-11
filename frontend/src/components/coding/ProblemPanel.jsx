
import { BookOpen } from "lucide-react";

function ProblemPanel({
  questions = [],
  selectedQuestion,
  onSelectQuestion,
  loading,
  error,
  onRetry,
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* Header */}
      <div className="border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2">
          <BookOpen size={18} className="text-violet-600" />
          <h2 className="text-base font-semibold text-slate-800">
            Problem Description
          </h2>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {loading && (
          <div className="py-10 text-center text-sm text-slate-500">
            Loading questions from server...
          </div>
        )}

        {!loading && error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4">
            <p className="text-sm text-red-700">{error}</p>

            <button
              onClick={onRetry}
              className="mt-3 rounded-md bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700"
            >
              Try Again
            </button>
          </div>
        )}

        {!loading && !error && questions.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
            <BookOpen className="mx-auto mb-3 text-slate-400" size={30} />
            <p className="font-medium text-slate-700">
              No questions available
            </p>
            <p className="mt-1 text-sm text-slate-500">
              The backend has not returned any questions.
            </p>
          </div>
        )}

        {!loading && !error && questions.length > 0 && (
          <div className="space-y-3">
            <h3 className="mb-3 text-sm font-semibold text-slate-700">
              Available Questions
            </h3>

            {questions.map((question) => {
              const isSelected =
                selectedQuestion?.questionId === question.questionId;

              return (
                <button
                  key={question.questionId}
                  onClick={() => onSelectQuestion(question)}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    isSelected
                      ? "border-violet-500 bg-violet-50"
                      : "border-slate-200 bg-white hover:border-violet-300 hover:bg-slate-50"
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-violet-700">
                      {question.topicName}
                    </span>

                    <span className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">
                      Question {question.questionNumber}
                    </span>
                  </div>

                  <p className="text-sm font-medium text-slate-800">
                    {question.questionText}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        {selectedQuestion && (
          <div className="mt-6 border-t border-slate-200 pt-5">
            <h3 className="mb-3 text-base font-semibold text-slate-800">
              Selected Question Details
            </h3>

            <div className="space-y-3 text-sm">
              <div>
                <p className="text-slate-500">Topic</p>
                <p className="font-medium text-slate-800">
                  {selectedQuestion.topicName}
                </p>
              </div>

              <div>
                <p className="text-slate-500">Question ID</p>
                <p className="break-all font-mono text-xs text-slate-700">
                  {selectedQuestion.questionId}
                </p>
              </div>

              <div>
                <p className="text-slate-500">Topic ID</p>
                <p className="font-mono text-xs text-slate-700">
                  {selectedQuestion.topicId}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ProblemPanel;
