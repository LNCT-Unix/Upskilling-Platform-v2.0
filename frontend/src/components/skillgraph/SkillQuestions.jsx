import { AlertCircle, ArrowRight, Unlock, Zap } from "lucide-react";

function QuestionState({ skill, loading, error, retry, modal }) {
  if (loading) {
    return (
      <div className={`flex items-center justify-center ${modal ? "py-2" : "py-10"} gap-3`}>
        <div className={`${modal ? "h-5 w-5" : "h-8 w-8"} animate-spin rounded-full border-2 border-[#7056ED] border-t-transparent`} />
        <p className="text-sm font-medium text-slate-500">
          {modal ? "Loading 5 questions for " : "Fetching questions for "}
          <span className="font-semibold text-slate-700">{skill.name}</span>...
        </p>
      </div>
    );
  }
  if (error) {
    return (
      <div className={`rounded-${modal ? "xl" : "xl"} border border-rose-100 bg-rose-50/70 ${modal ? "p-3" : "p-6"} text-center`}>
        <AlertCircle className={`mx-auto ${modal ? "h-5 w-5" : "h-6 w-6"} text-rose-500 mb-2`} />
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-violet-950/55 backdrop-blur-sm p-4 animate-in fade-in duration-150" onClick={onClose}>
      <div className="w-full max-w-xl overflow-hidden rounded-3xl border border-violet-100 bg-white shadow-[0_24px_80px_rgba(49,31,115,0.3)]" onClick={(event) => event.stopPropagation()}>
        <div className="h-1.5 bg-gradient-to-r from-[#7056ED] via-violet-500 to-indigo-400" />
        <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-violet-50 via-white to-indigo-50 px-6 py-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-violet-100 bg-white text-[#7056ED] shadow-sm">
              <Unlock className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="min-w-0 text-lg font-bold leading-snug text-slate-800">{skill.name}</h3>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button onClick={onClose} className="rounded-full border border-violet-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition-colors hover:border-violet-300 hover:bg-violet-50 cursor-pointer">Close</button>
            <button onClick={startTest} disabled={loading} className="flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7056ED] to-violet-500 px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-violet-500/25 transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-violet-500/30 cursor-pointer disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50">
              <Zap className="h-3.5 w-3.5 fill-current" /><span>Take a Quick Test</span><ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        {(loading || error) && <div className="border-t border-slate-100 px-5 py-3"><QuestionState skill={skill} loading={loading} error={error} retry={retry} modal /></div>}
      </div>
    </div>
  );
}

export default function SkillQuestions({ skill, loading, error, retry, onStart, modalOpen, onClose }) {
  if (!modalOpen || !skill) return null;
  return <QuestionModal skill={skill} loading={loading} error={error} retry={() => retry(skill)} onStart={onStart} onClose={onClose} />;
}
