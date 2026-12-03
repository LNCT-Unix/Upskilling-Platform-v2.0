import { useState } from "react";
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  Sparkles,
  BookOpen,
  ListChecks,
  ArrowRight,
  RotateCcw,
} from "lucide-react";
import { updateRevisionChecklistItem } from "../../api/revisionRoadmaps";

const RESOURCE_TYPE_LABELS = {
  video: "Video",
  tutorial: "Tutorial",
  documentation: "Docs",
  article: "Article",
  course: "Course",
};

const RESOURCE_TYPE_STYLES = {
  video: "bg-rose-50 text-rose-700 border-rose-200",
  tutorial: "bg-sky-50 text-sky-700 border-sky-200",
  documentation: "bg-emerald-50 text-emerald-700 border-emerald-200",
  article: "bg-amber-50 text-amber-700 border-amber-200",
  course: "bg-violet-50 text-violet-700 border-violet-200",
};

/**
 * Reusable dynamic revision roadmap panel displayed after a failed milestone quiz
 * and embedded inside the matching step on the Roadmap page.
 */
export default function RevisionPlanPanel({
  adaptation,
  onAdaptationUpdate,
  onAuthExpired,
  onRetakeQuiz,
  onOpenInRoadmap,
}) {
  const [updatingItemId, setUpdatingItemId] = useState(null);
  const [checklistError, setChecklistError] = useState("");

  if (!adaptation) return null;

  const topics = Array.isArray(adaptation.topics) ? adaptation.topics : [];
  const checklist = Array.isArray(adaptation.checklist)
    ? adaptation.checklist
    : [];
  const completedCount = checklist.filter((item) => item.completed).length;
  const percentComplete =
    typeof adaptation.percentComplete === "number"
      ? adaptation.percentComplete
      : checklist.length > 0
      ? Math.round((completedCount / checklist.length) * 100)
      : 0;

  async function handleToggleChecklist(item) {
    if (!adaptation._id || updatingItemId) return;

    const nextCompleted = !item.completed;
    setChecklistError("");
    setUpdatingItemId(item.itemId);

    // Optimistic update so checkbox feels instant
    const optimisticChecklist = checklist.map((entry) =>
      entry.itemId === item.itemId
        ? { ...entry, completed: nextCompleted }
        : entry
    );
    const optimisticDone = optimisticChecklist.filter((c) => c.completed).length;
    const optimisticPercent =
      optimisticChecklist.length > 0
        ? Math.round((optimisticDone / optimisticChecklist.length) * 100)
        : 0;

    onAdaptationUpdate?.({
      ...adaptation,
      checklist: optimisticChecklist,
      percentComplete: optimisticPercent,
    });

    try {
      const updated = await updateRevisionChecklistItem(
        adaptation._id,
        item.itemId,
        nextCompleted
      );
      if (updated) {
        onAdaptationUpdate?.(updated);
      }
    } catch (err) {
      // Revert optimistic state on error
      onAdaptationUpdate?.(adaptation);
      if (err.status === 401) {
        onAuthExpired?.();
        return;
      }
      setChecklistError(err.message || "Could not save checklist progress.");
    } finally {
      setUpdatingItemId(null);
    }
  }

  return (
    <section
      aria-label="Personalized Revision Plan"
      className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/70 via-white to-violet-50/50 p-5 text-left shadow-sm space-y-5"
    >
      {/* Header & Progress */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
              <Sparkles className="h-3.5 w-3.5" />
              Personalized Revision Plan
            </span>
            {typeof adaptation.score === "number" && (
              <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-700">
                Last quiz: {adaptation.score}/{adaptation.totalQuestions || 8}
              </span>
            )}
          </div>
          {adaptation.skillName && (
            <h4 className="text-lg font-bold text-slate-900">
              Catch-up plan for {adaptation.skillName}
            </h4>
          )}
        </div>

        <div className="text-right">
          <span className="text-xs font-bold text-violet-700">
            {percentComplete}% complete
          </span>
          {checklist.length > 0 && (
            <p className="text-xs text-slate-500">
              {completedCount} of {checklist.length} tasks done
            </p>
          )}
        </div>
      </div>

      {/* Progress bar */}
      {checklist.length > 0 && (
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
          <div
            className="h-full rounded-full bg-violet-600 transition-all duration-300"
            style={{ width: `${percentComplete}%` }}
          />
        </div>
      )}

      {/* Diagnostic summary */}
      {adaptation.summary && (
        <div className="rounded-xl border border-amber-100 bg-white/90 p-3.5">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-700 mb-1">
            What to focus on
          </p>
          <p className="text-sm leading-relaxed text-slate-700">
            {adaptation.summary}
          </p>
        </div>
      )}

      {/* Targeted study topics */}
      {topics.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <BookOpen className="h-4 w-4 text-violet-600" />
            <span>Targeted Topics ({topics.length})</span>
          </div>

          <div className="space-y-3">
            {topics.map((topic, idx) => {
              const keyPoints = Array.isArray(topic.keyPoints)
                ? topic.keyPoints
                : [];
              const resources = Array.isArray(topic.resources)
                ? topic.resources
                : [];

              return (
                <div
                  key={topic.topicId || `${topic.name}-${idx}`}
                  className="rounded-xl border border-violet-100 bg-white p-4 shadow-xs space-y-2.5"
                >
                  <div>
                    <h5 className="text-sm font-bold text-slate-900">
                      {idx + 1}. {topic.name}
                    </h5>
                    {topic.reason && (
                      <p className="mt-0.5 text-xs text-slate-600">
                        {topic.reason}
                      </p>
                    )}
                  </div>

                  {keyPoints.length > 0 && (
                    <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
                      {keyPoints.map((point, pIdx) => (
                        <li key={pIdx}>{point}</li>
                      ))}
                    </ul>
                  )}

                  {resources.length > 0 && (
                    <div className="pt-1 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Recommended resources
                      </p>
                      <div className="flex flex-col gap-1.5">
                        {resources.map((res, rIdx) => {
                          const typeLabel =
                            RESOURCE_TYPE_LABELS[res.type] || "Resource";
                          const typeStyle =
                            RESOURCE_TYPE_STYLES[res.type] ||
                            "bg-slate-50 text-slate-700 border-slate-200";
                          return (
                            <a
                              key={res.url || rIdx}
                              href={res.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group flex items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs hover:border-violet-200 hover:bg-violet-50/50 transition-colors"
                            >
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${typeStyle}`}
                                  >
                                    {typeLabel}
                                  </span>
                                  <span className="font-semibold text-slate-800 group-hover:text-violet-700">
                                    {res.title}
                                  </span>
                                  {res.platform && (
                                    <span className="text-slate-400">
                                      · {res.platform}
                                    </span>
                                  )}
                                </div>
                                {res.description && (
                                  <p className="text-[11px] text-slate-500">
                                    {res.description}
                                  </p>
                                )}
                              </div>
                              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-violet-600 mt-0.5" />
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Action checklist */}
      {checklist.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <ListChecks className="h-4 w-4 text-violet-600" />
            <span>Revision Checklist</span>
          </div>

          {checklistError && (
            <p className="text-xs font-medium text-rose-600">
              {checklistError}
            </p>
          )}

          <div className="space-y-2">
            {checklist.map((item) => {
              const isSaving = updatingItemId === item.itemId;
              return (
                <button
                  key={item.itemId}
                  type="button"
                  disabled={Boolean(updatingItemId)}
                  onClick={() => handleToggleChecklist(item)}
                  aria-pressed={Boolean(item.completed)}
                  className={`w-full flex items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer disabled:opacity-60 ${
                    item.completed
                      ? "border-emerald-200 bg-emerald-50/70 text-slate-500"
                      : "border-slate-200 bg-white text-slate-800 hover:border-violet-300"
                  }`}
                >
                  {item.completed ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-slate-400 mt-0.5" />
                  )}
                  <span
                    className={`flex-1 leading-relaxed ${
                      item.completed ? "line-through" : "font-medium"
                    }`}
                  >
                    {item.task}
                  </span>
                  {isSaving && (
                    <span className="text-[10px] font-semibold text-violet-600">
                      Saving...
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Optional Footer Actions */}
      {(onOpenInRoadmap || onRetakeQuiz) && (
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          {onOpenInRoadmap && (
            <button
              type="button"
              onClick={onOpenInRoadmap}
              className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-5 py-2 text-xs font-semibold text-white hover:bg-violet-700 cursor-pointer transition-colors"
            >
              <span>Open in Roadmap</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
          {onRetakeQuiz && (
            <button
              type="button"
              onClick={onRetakeQuiz}
              className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-white px-5 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-50 cursor-pointer transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Retake Quiz</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
