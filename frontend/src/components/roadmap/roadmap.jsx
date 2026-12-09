import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useRoadmapData } from "./useRoadmapData";
import {
  getStepId,
  getStepTitle,
  getStepTopics,
  getTopicKey,
  getTopicName,
  getTopicPoints,
} from "./roadmapUtils";

const resourceTypes = [
  ["videos", "▶ Video lectures"],
  ["docs", "📄 Docs"],
  ["courses", "🎓 Courses"],
];

const badgeStyle = {
  Completed: "bg-green-100 text-green-700",
  "In Progress": "bg-violet-100 text-violet-700",
  Locked: "bg-slate-100 text-slate-500",
  LEARNED: "bg-green-100 text-green-700",
  FRONTIER: "bg-violet-100 text-violet-700",
  LOCKED: "bg-slate-100 text-slate-500",
};

export default function Roadmap() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const track = searchParams.get("track") || "backend-development";

  const {
    categories,
    completed,
    skillStatuses,
    error,
    loadResources,
    loading,
    resourceError,
    resourceLoading,
    resources,
    setResourceError,
    toggleTopic,
  } = useRoadmapData(track);

  const categoryParam = searchParams.get("category");
  const stepParam = searchParams.get("step");
  const deepLinkAppliedRef = useRef(false);

  // UI states
  const [openCategory, setOpenCategory] = useState(null);
  const [openStep, setOpenStep] = useState(null);
  const [openResource, setOpenResource] = useState(null);
  const [resourceType, setResourceType] = useState(null);

  // Flattened list of all steps across all categories for sequential prerequisite check
  const allSteps = useMemo(() => {
    return categories.flatMap((category) => category.steps || []);
  }, [categories]);

  const getSkillStatus = useCallback(
    (step) => {
      if (!step?.skillId) return null;
      const status = (skillStatuses?.[step.skillId] || "").toUpperCase();
      return status || null;
    },
    [skillStatuses]
  );

  const isSkillUnlockedOrMastered = useCallback(
    (step) => {
      const status = getSkillStatus(step);
      return status === "UNLOCKED" || status === "MASTERED" || status === "COMPLETED";
    },
    [getSkillStatus]
  );

  // Check whether all topics in a given step are completed
  const isStepDone = useCallback(
    (step) => {
      const topics = getStepTopics(step);
      return (
        topics.length > 0 &&
        topics.every((topic, index) =>
          completed.includes(getTopicKey(step, topic, index))
        )
      );
    },
    [completed]
  );

  // Check whether a step is unlocked
  // Unlocks if it is the first step, its predecessor is completed, or its linked skill is unlocked/mastered.
  const isStepUnlocked = useCallback(
    (step) => {
      if (isSkillUnlockedOrMastered(step)) return true;

      const currentId = getStepId(step);
      const currentIndex = allSteps.findIndex(
        (item) => String(getStepId(item)) === String(currentId)
      );

      if (currentIndex === 0) return true;
      if (currentIndex === -1) return false;

      return isStepDone(allSteps[currentIndex - 1]);
    },
    [allSteps, isSkillUnlockedOrMastered, isStepDone]
  );

  useEffect(() => {
    if (deepLinkAppliedRef.current || categories.length === 0) return;
    if (!categoryParam && !stepParam) return;

    const targetCategory =
      categories.find((cat) => categoryParam && String(cat.id) === String(categoryParam)) ||
      categories.find((cat) =>
        (cat.steps || []).some((step) => stepParam && String(getStepId(step)) === String(stepParam))
      );

    if (targetCategory) {
      setOpenCategory(targetCategory.id);
      if (stepParam) {
        const targetStep = (targetCategory.steps || []).find(
          (step) => String(getStepId(step)) === String(stepParam)
        );
        if (targetStep && isStepUnlocked(targetStep)) {
          setOpenStep(getStepId(targetStep));
        }
      }
      deepLinkAppliedRef.current = true;
    }
  }, [categories, categoryParam, isStepUnlocked, stepParam]);

  // Category status calculation
  const getCategoryStatus = useCallback(
    (category) => {
      const steps = category.steps || [];
      if (steps.length > 0 && steps.every(isStepDone)) {
        return "Completed";
      }
      if (steps.some(isStepUnlocked)) {
        return "In Progress";
      }
      return "Locked";
    },
    [isStepDone, isStepUnlocked]
  );

  // Step status calculation
  const getStepStatus = useCallback(
    (step) => {
      if (isStepDone(step)) return "Completed";
      return isStepUnlocked(step) ? "In Progress" : "Locked";
    },
    [isStepDone, isStepUnlocked]
  );

  const selectedCategory = categories.find((item) => item.id === openCategory);

  // Loading state screen
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <p className="text-lg font-semibold text-violet-700">
          Loading roadmap...
        </p>
      </div>
    );
  }

  // Error state screen
  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-4">
        <p className="text-red-500 font-semibold">{error}</p>
        <button
          onClick={() => window.location.reload()}
          className="rounded-full bg-violet-600 px-6 py-2 text-white hover:bg-violet-700 cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl p-8">
      {/* Roadmap content */}
      <h2 className="text-3xl font-bold text-slate-800 mb-2">
          Learning Roadmap
        </h2>

        <p className="text-slate-600 mb-6">
          Your customized path to master backend development.
        </p>

        {/* Empty categories state */}
        {categories.length === 0 && (
          <div className="rounded-2xl bg-white p-8 text-center shadow">
            <p className="text-lg font-semibold text-slate-700 mb-2">
              No roadmap data found.
            </p>
            <p className="text-sm text-slate-500">
              The backend returned 0 roadmap categories. Ensure database migrations and roadmap seed data are applied.
            </p>
          </div>
        )}

        {/* Page 1: Categories View */}
        {!selectedCategory && categories.length > 0 && (
          <div className="space-y-4">
            {categories.map((cat) => {
              const status = getCategoryStatus(cat);
              const locked = status === "Locked" || status === "LOCKED";
              const steps = cat.steps || [];
              const done = steps.filter(isStepDone).length;

              return (
                <button
                  key={cat.id}
                  disabled={locked}
                  onClick={() => setOpenCategory(cat.id)}
                  className={`w-full rounded-2xl bg-white p-5 shadow flex items-center justify-between text-left ${
                    locked
                      ? "opacity-60 cursor-not-allowed"
                      : "cursor-pointer hover:shadow-md"
                  }`}
                >
                  <div>
                    <h3 className="text-lg font-bold text-slate-800">
                      {locked && "🔒 "}
                      {cat.id}. {cat.title}
                    </h3>

                    <p className="text-sm text-slate-500">
                      {done} of {steps.length} steps completed
                    </p>
                  </div>

                  <span
                    className={`text-xs font-bold px-3 py-1.5 rounded-full ${
                      badgeStyle[status] || "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {status}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Page 2: Steps inside selected category */}
        {selectedCategory && (
          <div>
            <button
              onClick={() => {
                setOpenCategory(null);
                setOpenStep(null);
                setOpenResource(null);
                setResourceType(null);
              }}
              className="mb-4 text-sm font-semibold text-violet-700 hover:underline cursor-pointer"
            >
              ← All categories
            </button>

            <h3 className="text-2xl font-bold text-slate-800 mb-4">
              {selectedCategory.id}. {selectedCategory.title}
            </h3>

            <div className="space-y-4">
              {(selectedCategory.steps || []).map((step) => {
                const id = getStepId(step);
                const title = getStepTitle(step);
                const topics = getStepTopics(step);
                const allTopicsCompleted = isStepDone(step);

                const status = getStepStatus(step);
                const skillStatus = getSkillStatus(step);
                const isSkillMastered = skillStatus === "MASTERED" || skillStatus === "COMPLETED";
                const isSkillUnlocked = skillStatus === "UNLOCKED" || skillStatus === "AVAILABLE";
                const locked = status === "Locked" || status === "LOCKED";
                const isOpen = openStep === id;

                return (
                  <div
                    key={id}
                    className={`rounded-2xl bg-white shadow ${
                      locked ? "opacity-60" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 p-5">
                      <button
                        disabled={locked}
                        onClick={() => setOpenStep(isOpen ? null : id)}
                        className={`flex-1 text-left ${
                          locked ? "cursor-not-allowed" : "cursor-pointer"
                        }`}
                      >
                        <h4 className="text-lg font-bold text-slate-800">
                          {locked && "🔒 "}
                          {id}. {title}
                        </h4>
                      </button>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isSkillMastered && (
                          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700">
                            Skill Mastered
                          </span>
                        )}
                        {!isSkillMastered && isSkillUnlocked && (
                          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-violet-100 text-violet-700">
                            Skill Unlocked
                          </span>
                        )}
                        {(step.skillId || step.skillSlug) && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate(
                                `/skills?skill=${encodeURIComponent(step.skillId || step.skillSlug)}`
                              )
                            }
                            className="text-xs font-semibold text-violet-700 hover:underline cursor-pointer px-2 py-1"
                          >
                            View in Skill Graph
                          </button>
                        )}
                        <span
                          className={`text-xs font-bold px-3 py-1.5 rounded-full ${
                            badgeStyle[status] || "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {status}
                        </span>
                      </div>
                    </div>

                    {/* Topics */}
                    {isOpen && (
                      <div className="px-5 pb-5 space-y-2">
                        {topics.map((topic, index) => {
                          const name = getTopicName(topic);
                          const points = getTopicPoints(topic);
                          const key = getTopicKey(step, topic, index);

                          const done = completed.includes(key);
                          const resourcesOpen = openResource === key;

                          const cacheKey = `${key}-${resourceType}`;
                          const links = resourceType
                            ? resources[cacheKey] || []
                            : [];

                          return (
                            <div
                              key={key}
                              className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <p className="font-bold text-slate-800 text-sm">
                                    {name}
                                  </p>

                                  <p className="text-xs text-slate-600">
                                    {Array.isArray(points)
                                      ? points.join(" · ")
                                      : ""}
                                  </p>
                                </div>

                                <div className="flex items-center gap-3 shrink-0">
                                  {/* Resources button */}
                                  <button
                                    onClick={() => {
                                      setOpenResource(
                                        resourcesOpen ? null : key
                                      );
                                      setResourceType(null);
                                      setResourceError("");
                                    }}
                                    className="text-xs font-semibold text-violet-700 hover:underline cursor-pointer"
                                  >
                                    Resources
                                  </button>

                                  {/* Completion checkbox */}
                                  <button
                                    onClick={() => toggleTopic(key)}
                                    title={
                                      done
                                        ? "Mark as not done"
                                        : "Mark as done"
                                    }
                                    className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-sm font-bold cursor-pointer transition-colors ${
                                      done
                                        ? "border-green-500 bg-green-500 text-white"
                                        : "border-slate-300 bg-white text-transparent hover:border-violet-400"
                                    }`}
                                  >
                                    ✓
                                  </button>
                                </div>
                              </div>

                              {/* Resource panel */}
                              {resourcesOpen && (
                                <div className="mt-2 border-t border-violet-200 pt-2">
                                  <p className="text-xs text-slate-600 mb-2">
                                    What kind of resources do you need?
                                  </p>

                                  <div className="flex flex-wrap gap-2">
                                    {resourceTypes.map(([type, label]) => (
                                      <button
                                        key={type}
                                        onClick={() => {
                                          setResourceType(type);
                                          loadResources(key, type);
                                        }}
                                        className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                                          resourceType === type
                                            ? "bg-violet-600 text-white"
                                            : "bg-white text-violet-700 border border-violet-200 hover:bg-violet-100"
                                        }`}
                                      >
                                        {label}
                                      </button>
                                    ))}
                                  </div>

                                  {resourceType && (
                                    <div className="mt-3">
                                      {resourceLoading === cacheKey && (
                                        <p className="text-sm text-slate-500">
                                          Loading resources...
                                        </p>
                                      )}

                                      {resourceError && (
                                        <p className="text-sm text-red-500">
                                          {resourceError}
                                        </p>
                                      )}

                                      {resourceLoading !== cacheKey &&
                                        !resourceError &&
                                        links.length === 0 &&
                                        resources[cacheKey] && (
                                          <p className="text-sm text-slate-500">
                                            No resources available yet.
                                          </p>
                                        )}

                                      {links.length > 0 && (
                                        <ul className="mt-2 space-y-1 text-sm">
                                          {links.map((link, idx) => (
                                            <li key={link.url || idx}>
                                              <a
                                                href={link.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-violet-700 hover:underline"
                                              >
                                                {link.title} ↗
                                              </a>
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {/* Show this step's quiz only after every topic is completed */}
                        {allTopicsCompleted && (
                          <div className="mt-5 flex justify-end border-t border-gray-200 pt-4">
                            <button
                              onClick={() => {
                                const skillIdentifier =
                                  step.skillId ||
                                  step.skillSlug ||
                                  step.slug ||
                                  (title || "")
                                    .toLowerCase()
                                    .replace(/\band\b/g, "")
                                    .replace(/[^a-z0-9]+/g, "-")
                                    .replace(/^-|-$/g, "");
                                navigate(`/milestone-assessment/${encodeURIComponent(skillIdentifier)}`, {
                                  state: {
                                    stepId: id,
                                    stepTitle: title,
                                    topics: topics.map((topic) => getTopicName(topic)),
                                  },
                                });
                              }}
                              className="rounded-full bg-violet-600 px-6 py-3 text-sm font-semibold text-white hover:bg-violet-700 transition-all cursor-pointer"
                            >
                              Take Quiz →
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
    </div>
  );
}
