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

// A skill milestone is "cleared" once the gateway marks the skill as MASTERED
// (set when the user scores 6 or more out of 8).
const PASSED_SKILL_STATUSES = ["MASTERED", "COMPLETED"];
const MILESTONE_PASS_MARK = 6;
const MILESTONE_TOTAL_QUESTIONS = 8;

const badgeStyle = {
    Completed: "bg-green-100 text-green-700",
    "In Progress": "bg-violet-100 text-violet-700",
    Unlocked: "bg-violet-100 text-violet-700",
    Locked: "bg-slate-100 text-slate-500",
    LEARNED: "bg-green-100 text-green-700",
    FRONTIER: "bg-violet-100 text-violet-700",
    LOCKED: "bg-slate-100 text-slate-500",
};

// Only allow normal web links from AI-generated resources
const isSafeUrl = (url) => typeof url === "string" && /^https?:\/\//i.test(url);

// The key used in the URL (?revised=...) to point at one skill's revised roadmap
const getRevisedKey = (step) => step?.skillSlug || step?.skillId || null;

// Revised roadmap: only the topics the learner got wrong in the milestone test
function RevisionPanel({ revision, onToggleItem, onRetake, onCodingQuestions }) {
    const topics = revision.topics || [];
    const checklist = revision.checklist || [];
    const topicIds = new Set(topics.map((topic) => topic.topicId));
    const otherItems = checklist.filter((item) => !item.topicId || !topicIds.has(item.topicId));
    const percent = Math.max(0, Math.min(100, Number(revision.percentComplete) || 0));

    const renderItem = (item) => (
        <li key={item.itemId} className="flex items-start gap-2">
            <button
                type="button"
                onClick={() => onToggleItem(revision._id, item.itemId, !item.completed)}
                title={item.completed ? "Mark as not done" : "Mark as done"}
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold cursor-pointer transition-colors ${item.completed
                    ? "border-green-500 bg-green-500 text-white"
                    : "border-slate-300 bg-white text-transparent hover:border-violet-400"
                    }`}
            >
                ✓
            </button>
            <span className={`text-xs ${item.completed ? "text-slate-400 line-through" : "text-slate-700"}`}>
                {item.task}
            </span>
        </li>
    );

    return (
        <div>
            {revision.summary && <p className="text-sm text-slate-700">{revision.summary}</p>}

            <div className="mt-3">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>Revised roadmap progress</span>
                    <span>{percent}%</span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-violet-500 transition-all" style={{ width: `${percent}%` }} />
                </div>
            </div>

            {topics.length === 0 && (
                <p className="mt-3 text-sm text-slate-500">No topics were generated for this plan.</p>
            )}

            <div className="mt-3 space-y-3">
                {topics.map((topic) => {
                    const items = checklist.filter((item) => item.topicId === topic.topicId);
                    const resources = (topic.resources || []).filter((resource) => isSafeUrl(resource.url));

                    return (
                        <div key={topic.topicId} className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3">
                            <p className="text-sm font-bold text-slate-800">{topic.name}</p>
                            {topic.reason && <p className="mt-0.5 text-xs text-slate-600">{topic.reason}</p>}

                            {(topic.keyPoints || []).length > 0 && (
                                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-slate-700">
                                    {topic.keyPoints.map((point, index) => (
                                        <li key={index}>{point}</li>
                                    ))}
                                </ul>
                            )}

                            {resources.length > 0 && (
                                <ul className="mt-2 space-y-1 text-xs">
                                    {resources.map((resource, index) => (
                                        <li key={resource.url || index}>
                                            <a
                                                href={resource.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-violet-700 hover:underline"
                                            >
                                                {resource.title} ↗
                                            </a>
                                            {(resource.platform || resource.type) && (
                                                <span className="text-slate-500">
                                                    {" "}
                                                    · {[resource.platform, resource.type].filter(Boolean).join(" · ")}
                                                </span>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}

                            {items.length > 0 && <ul className="mt-3 space-y-1.5">{items.map(renderItem)}</ul>}
                        </div>
                    );
                })}

                {otherItems.length > 0 && (
                    <div className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3">
                        <p className="text-sm font-bold text-slate-800">More practice</p>
                        <ul className="mt-2 space-y-1.5">{otherItems.map(renderItem)}</ul>
                    </div>
                )}
            </div>

            <div className="mt-4 flex flex-wrap justify-end gap-3">
                <button
                    type="button"
                    onClick={onRetake}
                    className="rounded-full bg-violet-600 px-5 py-2 text-xs font-semibold text-white hover:bg-violet-700 cursor-pointer"
                >
                    I&apos;m ready — Retake Quiz
                </button>
                <button
                    type="button"
                    onClick={onCodingQuestions}
                    className="rounded-full bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                    Coding Questions →
                </button>
            </div>
        </div>
    );
}

// Shown right on the roadmap page after a failed milestone: asks the learner
// whether they want the revised roadmap or want to retake the quiz straight away.
function RevisionPrompt({ step, revision, onAccept, onRetake, onDismiss }) {
    return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 shadow-sm">
            <p className="text-sm font-bold text-rose-700">
                You scored {revision.score ?? 0}/{revision.totalQuestions || MILESTONE_TOTAL_QUESTIONS} on
                {" "}&ldquo;{getStepTitle(step)}&rdquo;
            </p>
            <p className="mt-1 text-sm text-slate-700">
                You need {MILESTONE_PASS_MARK}/{MILESTONE_TOTAL_QUESTIONS} to unlock the next skill.
                Would you like a <span className="font-semibold">revised roadmap</span> that covers only the topics
                you missed?
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
                <button
                    type="button"
                    onClick={onAccept}
                    className="rounded-full bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 cursor-pointer"
                >
                    Yes, show my revised roadmap
                </button>
                <button
                    type="button"
                    onClick={onRetake}
                    className="rounded-full border border-violet-300 bg-white px-4 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-50 cursor-pointer"
                >
                    No, retake the quiz
                </button>
                <button
                    type="button"
                    onClick={onDismiss}
                    className="px-3 py-2 text-xs font-semibold text-slate-500 hover:underline cursor-pointer"
                >
                    Not now
                </button>
            </div>
        </div>
    );
}

export default function Roadmap() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const track = searchParams.get("track") || "backend-development";

    const {
        categories,
        completed,
        dismissedRevisionIds,
        dismissRevisionPrompt,
        recoverRevision,
        revisions,
        skillStatuses,
        error,
        loadResources,
        loading,
        resourceError,
        resourceLoading,
        resources,
        setResourceError,
        toggleRevisionItem,
        toggleTopic,
    } = useRoadmapData(track);

    const categoryParam = searchParams.get("category");
    const stepParam = searchParams.get("step");
    // ?revised=<skillSlug|skillId> => full-page revised roadmap view
    const revisedParam = searchParams.get("revised");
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

    // True once the user has cleared (passed) this step's milestone test
    const isMilestonePassed = useCallback(
        (step) => PASSED_SKILL_STATUSES.includes(getSkillStatus(step)),
        [getSkillStatus]
    );

    // Latest active revised roadmap for a step's skill (created after a failed milestone).
    // `revisions` is already sorted newest-first by the hook.
    const getRevision = useCallback(
        (step) => {
            if (!step || (!step.skillId && !step.skillSlug)) return null;
            return (
                (revisions || []).find(
                    (revision) =>
                        revision.status !== "ARCHIVED" &&
                        ((step.skillId && revision.skillId === step.skillId) ||
                            (step.skillSlug && revision.skillSlug === step.skillSlug))
                ) || null
            );
        },
        [revisions]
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

    // A step is completed once its milestone is passed.
    // (A step that has no linked skill has no milestone, so finishing its topics completes it.)
    const isStepCompleted = useCallback(
        (step) => (step?.skillId ? isMilestonePassed(step) : isStepDone(step)),
        [isMilestonePassed, isStepDone]
    );

    // Check whether a step is unlocked.
    // Unlocks only if it is the first step, its own milestone is already passed,
    // or the milestone of the step before it has been passed. Until then it stays locked.
    const isStepUnlocked = useCallback(
        (step) => {
            if (isMilestonePassed(step)) return true;

            const currentId = getStepId(step);
            const currentIndex = allSteps.findIndex(
                (item) => String(getStepId(item)) === String(currentId)
            );

            if (currentIndex === 0) return true;
            if (currentIndex === -1) return false;

            return isStepCompleted(allSteps[currentIndex - 1]);
        },
        [allSteps, isMilestonePassed, isStepCompleted]
    );

    // Failed milestones the learner has not yet answered "do you want a revised roadmap?" for
    const revisionPrompts = useMemo(() => {
        const prompts = [];
        categories.forEach((category) => {
            (category.steps || []).forEach((step) => {
                if (isMilestonePassed(step)) return;
                const revision = getRevision(step);
                if (!revision || dismissedRevisionIds.includes(revision._id)) return;
                prompts.push({ category, step, revision });
            });
        });
        return prompts;
    }, [categories, dismissedRevisionIds, getRevision, isMilestonePassed]);

    // Safety net: if the learner's current (unlocked, not yet passed) skill has no revised
    // roadmap, ask the gateway to build it from their latest failed attempt - once per skill
    // per visit. Skills that were never attempted or were passed simply get nothing back.
    const recoveryTriedRef = useRef(new Set());
    useEffect(() => {
        if (loading) return;
        allSteps.forEach((step) => {
            if (!step.skillId || recoveryTriedRef.current.has(step.skillId)) return;
            if (isMilestonePassed(step) || !isStepUnlocked(step) || getRevision(step)) return;
            recoveryTriedRef.current.add(step.skillId);
            recoverRevision(step.skillId);
        });
    }, [allSteps, getRevision, isMilestonePassed, isStepUnlocked, loading, recoverRevision]);

    // Open / close the full-page revised roadmap (kept in the URL so refresh and Back work)
    const openRevised = useCallback(
        (step) => {
            const key = getRevisedKey(step);
            if (!key) return;
            setSearchParams((previous) => {
                const next = new URLSearchParams(previous);
                next.set("revised", key);
                return next;
            });
        },
        [setSearchParams]
    );

    const closeRevised = useCallback(
        (categoryId) => {
            if (categoryId != null) setOpenCategory(categoryId);
            setSearchParams((previous) => {
                const next = new URLSearchParams(previous);
                next.delete("revised");
                return next;
            });
        },
        [setSearchParams]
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
            if (steps.length > 0 && steps.every(isStepCompleted)) {
                return "Completed";
            }
            if (steps.some(isStepUnlocked)) {
                return "In Progress";
            }
            return "Locked";
        },
        [isStepCompleted, isStepUnlocked]
    );

    // Step status calculation (Completed only after the milestone is passed)
    const getStepStatus = useCallback(
        (step) => {
            if (isStepCompleted(step)) return "Completed";
            return isStepUnlocked(step) ? "Unlocked" : "Locked";
        },
        [isStepCompleted, isStepUnlocked]
    );

    // Open the 8-question milestone test for a step (used by "Take Quiz" and "Retake Quiz")
    const openMilestone = useCallback(
        (step) => {
            const id = getStepId(step);
            const title = getStepTitle(step);
            const topics = getStepTopics(step);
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
                    track,
                    skillId: step.skillId || "",
                    skillSlug: step.skillSlug || "",
                    topics: topics.map((topic) => getTopicName(topic)),
                },
            });
        },
        [navigate, track]
    );

    // Open the 3-question GitHub viva assessment for a completed category (used by "Take Test")
    const openCategoryTest = useCallback(
        (category) => {
            const steps = category?.steps || [];
            const lastStep = steps[steps.length - 1];
            const title = category?.title || getStepTitle(lastStep);
            const skillIdentifier =
                lastStep?.skillSlug ||
                lastStep?.skillId ||
                (title || "")
                    .toLowerCase()
                    .replace(/\band\b/g, "")
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/^-|-$/g, "");
            const params = new URLSearchParams({
                track,
                skillSlug: lastStep?.skillSlug || skillIdentifier,
            });
            navigate(`/github-assessment/${encodeURIComponent(skillIdentifier)}?${params.toString()}`, {
                state: {
                    categoryId: category?.id,
                    categoryTitle: category?.title,
                    stepId: lastStep ? getStepId(lastStep) : undefined,
                    stepTitle: title,
                    track,
                    skillId: lastStep?.skillId || "",
                    skillSlug: lastStep?.skillSlug || "",
                    topics: steps.flatMap((step) =>
                        getStepTopics(step).map((topic) => getTopicName(topic))
                    ),
                },
            });
        },
        [navigate, track]
    );

    // Open the coding questions workspace for a step (used by "Coding Questions")
    const openCodingWorkspace = useCallback(
        (step) => {
            const title = getStepTitle(step);
            const skillIdentifier =
                step.skillSlug ||
                step.skillId ||
                step.slug ||
                (title || "")
                    .toLowerCase()
                    .replace(/\band\b/g, "")
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/^-|-$/g, "");
            navigate(`/coding-workspace/${encodeURIComponent(skillIdentifier)}?track=${encodeURIComponent(track)}`, {
                state: {
                    stepId: getStepId(step),
                    stepTitle: title,
                    track,
                    skillId: step.skillId || "",
                    skillSlug: step.skillSlug || "",
                    topics: getStepTopics(step).map((topic) => getTopicName(topic)),
                },
            });
        },
        [navigate, track]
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

    // Full-page revised roadmap view (?revised=<skill>)
    if (revisedParam) {
        const revisedStep = allSteps.find(
            (step) =>
                String(step.skillSlug) === revisedParam || String(step.skillId) === revisedParam
        );
        const revisedCategory = revisedStep
            ? categories.find((category) => (category.steps || []).includes(revisedStep))
            : null;
        const revision = revisedStep ? getRevision(revisedStep) : null;
        const alreadyCleared = revisedStep ? isMilestonePassed(revisedStep) : false;

        return (
            <div className="mx-auto max-w-4xl p-8">
                <button
                    onClick={() => closeRevised(revisedCategory?.id)}
                    className="mb-4 text-sm font-semibold text-violet-700 hover:underline cursor-pointer"
                >
                    ← Back to roadmap
                </button>

                {revisedStep && revision && !alreadyCleared ? (
                    <div className="rounded-2xl bg-white p-6 shadow">
                        <h2 className="text-2xl font-bold text-slate-800">
                            Revised roadmap: {getStepTitle(revisedStep)}
                        </h2>
                        <p className="mt-1 mb-4 text-sm text-slate-600">
                            You scored {revision.score ?? 0}/{revision.totalQuestions || MILESTONE_TOTAL_QUESTIONS}.
                            Study these topics, then retake the quiz (you need {MILESTONE_PASS_MARK}/
                            {MILESTONE_TOTAL_QUESTIONS}).
                        </p>
                        <RevisionPanel
                            revision={revision}
                            onToggleItem={toggleRevisionItem}
                            onRetake={() => openMilestone(revisedStep)}
                            onCodingQuestions={() => openCodingWorkspace(revisedStep)}
                        />
                    </div>
                ) : (
                    <div className="rounded-2xl bg-white p-8 text-center shadow">
                        <p className="text-lg font-semibold text-slate-700">
                            {alreadyCleared
                                ? "You have already cleared this milestone — no revised roadmap needed."
                                : "No revised roadmap is available for this skill."}
                        </p>
                    </div>
                )}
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

            {/* After a failed milestone: ask whether the learner wants the revised roadmap */}
            {revisionPrompts.length > 0 && (
                <div className="mb-6 space-y-3">
                    {revisionPrompts.map(({ step, revision }) => (
                        <RevisionPrompt
                            key={revision._id}
                            step={step}
                            revision={revision}
                            onAccept={() => openRevised(step)}
                            onRetake={() => openMilestone(step)}
                            onDismiss={() => dismissRevisionPrompt(revision._id)}
                        />
                    ))}
                </div>
            )}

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
                        const completedCategory = status === "Completed";
                        const steps = cat.steps || [];
                        const done = steps.filter(isStepCompleted).length;

                        return (
                            <div
                                key={cat.id}
                                className={`w-full rounded-2xl bg-white p-5 shadow flex flex-wrap items-center justify-between gap-3 ${
                                    locked ? "opacity-60" : "hover:shadow-md"
                                }`}
                            >
                                <button
                                    type="button"
                                    disabled={locked}
                                    onClick={() => setOpenCategory(cat.id)}
                                    className={`flex-1 text-left ${
                                        locked ? "cursor-not-allowed" : "cursor-pointer"
                                    }`}
                                >
                                    <h3 className="text-lg font-bold text-slate-800">
                                        {locked && "🔒 "}
                                        {cat.id}. {cat.title}
                                    </h3>

                                    <p className="text-sm text-slate-500">
                                        {done} of {steps.length} steps completed
                                    </p>
                                </button>

                                <div className="flex items-center gap-3 shrink-0">
                                    {completedCategory && (
                                        <button
                                            type="button"
                                            onClick={() => openCategoryTest(cat)}
                                            className="rounded-full bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-900 cursor-pointer"
                                        >
                                            Take Test →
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
                        );
                    })}

                    {(() => {
                        const completedCategoriesCount = categories.filter(
                            (cat) => getCategoryStatus(cat) === "Completed"
                        ).length;
                        const allCategoriesCompleted =
                            categories.length > 0 &&
                            completedCategoriesCount === categories.length;

                        return (
                            <div
                                className={`w-full rounded-2xl border p-5 shadow flex flex-wrap items-center justify-between gap-3 ${
                                    allCategoriesCompleted
                                        ? "border-violet-200 bg-violet-50 hover:shadow-md"
                                        : "border-slate-200 bg-white opacity-60"
                                }`}
                            >
                                <div className="flex-1 text-left">
                                    <h3 className="text-lg font-bold text-slate-800">
                                        {!allCategoriesCompleted && "🔒 "}
                                        Major Project
                                    </h3>
                                    <p className="text-sm text-slate-500">
                                        {allCategoriesCompleted
                                            ? "All categories completed! Start your capstone project and submit your repository."
                                            : `Complete all categories to unlock (${completedCategoriesCount} of ${categories.length} completed)`}
                                    </p>
                                </div>

                                <div className="flex items-center gap-3 shrink-0">
                                    {allCategoriesCompleted ? (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                navigate(
                                                    `/major-project?track=${encodeURIComponent(track)}`,
                                                    { state: { track } }
                                                )
                                            }
                                            className="rounded-full bg-violet-600 px-5 py-2 text-xs font-semibold text-white hover:bg-violet-700 cursor-pointer"
                                        >
                                            Start Major Project →
                                        </button>
                                    ) : (
                                        <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-slate-100 text-slate-500">
                                            Locked
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })()}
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

                            // Failed milestone (below 6/8): a revised roadmap exists for this skill
                            const revision = isSkillMastered ? null : getRevision(step);
                            const milestoneFailed = Boolean(revision);

                            // Ticks are final once the quiz is ready, failed or passed
                            const ticksLocked = allTopicsCompleted || isSkillMastered || milestoneFailed;

                            return (
                                <div
                                    key={id}
                                    className={`rounded-2xl bg-white shadow ${locked ? "opacity-60" : ""
                                        }`}
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2 p-5">
                                        <button
                                            disabled={locked}
                                            onClick={() => setOpenStep(isOpen ? null : id)}
                                            className={`flex-1 text-left ${locked ? "cursor-not-allowed" : "cursor-pointer"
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
                                            {/* A locked step must not offer anything that looks unlocked */}
                                            {!locked && !isSkillMastered && isSkillUnlocked && (
                                                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-violet-100 text-violet-700">
                                                    Skill Unlocked
                                                </span>
                                            )}
                                            {!locked && (step.skillId || step.skillSlug) && (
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
                                                className={`text-xs font-bold px-3 py-1.5 rounded-full ${badgeStyle[status] || "bg-slate-100 text-slate-500"
                                                    }`}
                                            >
                                                {status}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Milestone not cleared: retake the quiz or open the revised roadmap */}
                                    {milestoneFailed && (
                                        <div className="mx-5 mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4">
                                            <p className="text-sm font-bold text-rose-700">
                                                Milestone not cleared — you scored {revision.score ?? 0}/
                                                {revision.totalQuestions || MILESTONE_TOTAL_QUESTIONS}
                                            </p>
                                            <p className="mt-1 text-xs text-slate-600">
                                                You need {MILESTONE_PASS_MARK}/{MILESTONE_TOTAL_QUESTIONS} to unlock the next skill.
                                                Retake the quiz, or study a revised roadmap that covers only the topics you missed.
                                            </p>

                                            <div className="mt-3 flex flex-wrap gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => openMilestone(step)}
                                                    className="rounded-full bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 cursor-pointer"
                                                >
                                                    Retake Quiz
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openCodingWorkspace(step)}
                                                    className="rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                                                >
                                                    Coding Questions →
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openRevised(step)}
                                                    className="rounded-full border border-violet-300 bg-white px-4 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-50 cursor-pointer"
                                                >
                                                    Show revised roadmap
                                                </button>
                                            </div>
                                        </div>
                                    )}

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
                                                                    disabled={done && ticksLocked}
                                                                    onClick={() => toggleTopic(key)}
                                                                    title={
                                                                        done
                                                                            ? ticksLocked
                                                                                ? "Completed (locked)"
                                                                                : "Mark as not done"
                                                                            : "Mark as done"
                                                                    }
                                                                    className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-sm font-bold cursor-pointer disabled:cursor-not-allowed transition-colors ${done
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
                                                                            className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${resourceType === type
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

                                            {/* Quiz and Coding Questions sit below the topics, also after a failed milestone */}
                                            {(allTopicsCompleted || milestoneFailed) && (
                                                <div className="mt-5 flex flex-wrap justify-end gap-3 border-t border-gray-200 pt-4">
                                                    <button
                                                        type="button"
                                                        onClick={() => openMilestone(step)}
                                                        className="rounded-full bg-violet-600 px-6 py-3 text-sm font-semibold text-white hover:bg-violet-700 transition-all cursor-pointer"
                                                    >
                                                        {milestoneFailed ? "Retake Quiz →" : "Take Quiz →"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => openCodingWorkspace(step)}
                                                        className="rounded-full bg-emerald-600 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-700 transition-all cursor-pointer"
                                                    >
                                                        Coding Questions →
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {getCategoryStatus(selectedCategory) === "Completed" && (
                        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow">
                            <div>
                                <p className="text-sm font-bold text-slate-800">
                                    {selectedCategory.title} completed
                                </p>
                                <p className="text-xs text-slate-500">
                                    Take the 3-question viva test based on your GitHub repository.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => openCategoryTest(selectedCategory)}
                                className="rounded-full bg-slate-800 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-900 transition-all cursor-pointer"
                            >
                                Take Test →
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
