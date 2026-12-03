import { AlertCircle, ArrowRight, HelpCircle, X, Zap } from "lucide-react";

function QuestionList({ questions, modal }) {
  const cardClass = modal
    ? "rounded-2xl border border-slate-100 bg-slate-50/70 p-4 transition-all hover:border-purple-200 hover:bg-white hover:shadow-sm"
    : "rounded-xl border border-slate-100 bg-slate-50/70 p-4 transition-all hover:border-purple-200 hover:bg-white hover:shadow-sm";
  const optionClass = modal
    ? "flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-1.5 text-xs text-slate-700"
    : "flex items-center gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-1.5 text-xs text-slate-700";

  return questions.map((question, index) => (
    <div
      key={question.id || index}
      className={cardClass}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-100 text-xs font-bold text-[#7056ED]">
          {index + 1}
        </span>
        <div className="flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-slate-800">{question.text}</p>
            <span className="shrink-0 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-500">
              {question.difficulty || "BEGINNER"}
            </span>
          </div>
          {question.options && Object.keys(question.options).length > 0 && (
            <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {Object.entries(question.options).map(([key, text]) => (
                <div
                  key={key}
                  className={optionClass}
                >
                  <span className="font-bold text-[#7056ED]">{key}.</span>
                  <span className="truncate">{text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  ));
}

function QuestionState({ skill, loading, error, retry, modal }) {
  if (loading) {
    return (
      <div className={`flex flex-col items-center justify-center ${modal ? "py-16" : "py-10"} gap-3`}>
        <div className={`${modal ? "h-9 w-9" : "h-8 w-8"} animate-spin rounded-full border-3 border-[#7056ED] border-t-transparent`} />
        <p className="text-sm font-medium text-slate-500">
          {modal ? "Loading 5 questions for " : "Fetching questions for "}
          <span className="font-semibold text-slate-700">{skill.name}</span>...
        </p>
      </div>
    );
  }
  if (error) {
    return (
      <div className={`rounded-${modal ? "2xl" : "xl"} border border-rose-100 bg-rose-50/70 ${modal ? "p-6" : "p-6"} text-center`}>
        <AlertCircle className={`mx-auto ${modal ? "h-7 w-7" : "h-6 w-6"} text-rose-500 mb-2`} />
        <p className="text-sm font-semibold text-rose-800">{error}</p>
        <button
          onClick={retry}
          className={`${modal ? "mt-3 rounded-full bg-rose-600 px-5 py-2 text-xs hover:bg-rose-700" : "mt-3 rounded-full bg-rose-600 px-5 py-1.5 text-xs hover:bg-rose-700"} font-semibold text-white cursor-pointer`}
        >
          {modal ? "Retry" : "Retry Fetching"}
        </button>
      </div>
    );
  }
  return null;
}

function QuestionHeader({ skill }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold uppercase tracking-wider text-[#7056ED]">
        {skill.categoryName || "Skill Assessment"}
      </span>
      <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-bold text-[#7056ED] border border-purple-200">
        <HelpCircle className="h-3 w-3" /> 5 Questions
      </span>
    </div>
  );
}

function InlineQuestions({ skill, questions, loading, error, retry, onStart }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2"><QuestionHeader skill={skill} /></div>
          <h3 className="mt-1 text-2xl font-bold text-slate-800">{skill.name}</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Review key questions for this skill to test your understanding, or start a quick test.
          </p>
        </div>
        <button onClick={() => onStart(skill)} className="flex items-center justify-center gap-2 self-start sm:self-center rounded-full bg-[#7056ED] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#5f44e2] cursor-pointer shadow-md shadow-purple-500/20 transition-all hover:scale-[1.02]">
          <Zap className="h-4 w-4 fill-current" /><span>Take a Quick Test</span><ArrowRight className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-5">
        <QuestionState skill={skill} loading={loading} error={error} retry={retry} />
        {!loading && !error && questions.length > 0 && (
          <div className="space-y-3.5">
            <QuestionList questions={questions} modal={false} />
            <div className="mt-5 flex flex-col sm:flex-row items-center justify-between gap-3 rounded-xl border border-purple-100 bg-purple-50/50 p-4">
              <div className="text-center sm:text-left">
                <p className="text-xs font-bold text-slate-800">Ready to test your knowledge?</p>
                <p className="text-xs text-slate-500">Start the test to evaluate your mastery and update your graph.</p>
              </div>
              <button onClick={() => onStart(skill)} className="flex items-center gap-1.5 rounded-full bg-[#7056ED] px-6 py-2 text-xs font-semibold text-white hover:bg-[#5f44e2] cursor-pointer shadow-sm shadow-purple-500/20">
                <span>Start {skill.name} Test</span><ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function QuestionModal({ skill, questions, loading, error, retry, onStart, onClose }) {
  function startTest() {
    onClose();
    onStart(skill);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-in fade-in duration-150" onClick={onClose}>
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col rounded-3xl bg-white shadow-2xl border border-slate-100 overflow-hidden" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5 bg-white shrink-0">
          <div><QuestionHeader skill={skill} /><h3 className="mt-1 text-2xl font-bold text-slate-800">{skill.name}</h3></div>
          <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer" title="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <QuestionState skill={skill} loading={loading} error={error} retry={retry} modal />
          {!loading && !error && questions.length > 0 && (
            <div className="space-y-3.5">
              <p className="text-xs text-slate-500 font-medium">Review these 5 questions or click <b>Take a Quick Test</b> to launch the assessment.</p>
              <QuestionList questions={questions} modal />
            </div>
          )}
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 px-6 py-4 bg-slate-50 shrink-0">
          <div className="text-center sm:text-left">
            <p className="text-xs font-bold text-slate-800">5 Questions Available</p>
            <p className="text-[11px] text-slate-500">Click to start test flow for this skill.</p>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button onClick={onClose} className="flex-1 sm:flex-initial rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer">Close</button>
            <button onClick={startTest} className="flex-1 sm:flex-initial flex items-center justify-center gap-2 rounded-full bg-[#7056ED] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#5f44e2] cursor-pointer shadow-md shadow-purple-500/20 transition-all hover:scale-[1.02]">
              <Zap className="h-3.5 w-3.5 fill-current" /><span>Take a Quick Test</span><ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SkillQuestions({ skill, questions, loading, error, retry, onStart, modalOpen, onClose }) {
  if (!skill) return null;
  return (
    <>
      <InlineQuestions skill={skill} questions={questions} loading={loading} error={error} retry={retry} onStart={onStart} />
      {modalOpen && <QuestionModal skill={skill} questions={questions} loading={loading} error={error} retry={retry} onStart={onStart} onClose={onClose} />}
    </>
  );
}
