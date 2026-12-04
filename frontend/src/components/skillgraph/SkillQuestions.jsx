import { AlertCircle, ArrowRight, X, Zap } from "lucide-react";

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

function QuestionModal({ skill, loading, error, retry, onStart, onClose }) {
  async function startTest() {
    if (loading) return;
    try {
      await onStart(skill);
      onClose();
    } catch {
      // The hook exposes the request error in the popup.
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-in fade-in duration-150" onClick={onClose}>
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col rounded-3xl bg-white shadow-2xl border border-slate-100 overflow-hidden" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5 bg-white shrink-0">
          <h3 className="text-2xl font-bold text-slate-800">{skill.name}</h3>
          <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer" title="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <QuestionState skill={skill} loading={loading} error={error} retry={retry} modal />
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 px-6 py-4 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button onClick={onClose} className="flex-1 sm:flex-initial rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer">Close</button>
            <button onClick={startTest} disabled={loading} className="flex-1 sm:flex-initial flex items-center justify-center gap-2 rounded-full bg-[#7056ED] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#5f44e2] cursor-pointer shadow-md shadow-purple-500/20 transition-all hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-50">
              <Zap className="h-3.5 w-3.5 fill-current" /><span>Take a Quick Test</span><ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SkillQuestions({ skill, loading, error, retry, onStart, modalOpen, onClose }) {
  if (!modalOpen || !skill) return null;
  return <QuestionModal skill={skill} loading={loading} error={error} retry={() => retry(skill)} onStart={onStart} onClose={onClose} />;
}
