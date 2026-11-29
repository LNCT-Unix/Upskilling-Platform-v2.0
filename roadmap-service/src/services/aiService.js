const { GoogleGenAI, Type } = require("@google/genai");
const Roadmap = require("../models/Roadmap.js");
const MilestoneAdaptation = require("../models/MilestoneAdaptation.js");

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const PROMPT_VERSION = process.env.PROMPT_VERSION || "roadmap-v1";
const ADAPTATION_PROMPT_VERSION = "milestone-adaptation-v1";
const AI_TIMEOUT_MS = 45000;

const RESOURCE_TYPES = ["video", "tutorial", "documentation", "article", "course"];

const roadmapResponseSchema = {
  type: Type.OBJECT,
  properties: {
    skillGaps: {
      type: Type.ARRAY,
      items: { type: Type.STRING }
    },
    steps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          stepId: { type: Type.STRING },
          sequence: { type: Type.INTEGER },
          category: { type: Type.STRING },
          title: { type: Type.STRING },
          skill: { type: Type.STRING },
          level: {
            type: Type.STRING,
            enum: ["beginner", "intermediate", "advanced"]
          },
          prerequisites: {
            type: Type.ARRAY,
            items: { type: Type.STRING }
          },
          estimatedHours: { type: Type.NUMBER },
          reason: { type: Type.STRING },
          topics: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                topicId: { type: Type.STRING },
                name: { type: Type.STRING },
                points: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING }
                }
              },
              required: ["topicId", "name", "points"]
            }
          },
          project: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING }
            },
            required: ["title", "description"]
          },
          resources: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                url: { type: Type.STRING },
                type: {
                  type: Type.STRING,
                  enum: ["video", "tutorial", "documentation", "article", "course", "project"]
                },
                platform: { type: Type.STRING },
                description: { type: Type.STRING }
              },
              required: ["title", "url", "type", "platform", "description"]
            }
          }
        },
        required: [
          "stepId",
          "sequence",
          "category",
          "title",
          "skill",
          "level",
          "prerequisites",
          "estimatedHours",
          "reason",
          "topics",
          "project",
          "resources"
        ]
      }
    }
  },
  required: ["skillGaps", "steps"]
};

function createAiError(message) {
  const err = new Error(message);
  err.statusCode = 502;
  return err;
}

function isValidHttpsUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function sanitizeResources(rawResources, { excludedUrls = new Set(), allowedTypes = RESOURCE_TYPES } = {}) {
  if (!Array.isArray(rawResources)) return [];

  const valid = rawResources
    .filter((r) => r && typeof r.url === "string" && isValidHttpsUrl(r.url.trim()))
    .map((r) => ({
      title: String(r.title || "").trim(),
      url: r.url.trim(),
      type: allowedTypes.includes(r.type) ? r.type : "article",
      platform: String(r.platform || "").trim(),
      description: String(r.description || "").trim()
    }))
    .filter((r) => r.title && r.url);

  const alternativeOnly = valid.filter((r) => !excludedUrls.has(r.url));
  return alternativeOnly.length > 0 ? alternativeOnly : valid;
}

async function callGeminiJson(prompt, schema, userId, label) {
  const aiStart = Date.now();
  let response;
  try {
    response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        abortSignal: AbortSignal.timeout(AI_TIMEOUT_MS),
        responseMimeType: "application/json",
        responseSchema: schema
      }
    });
    console.log(`[AI] Gemini (${MODEL_NAME}) ${label} responded in ${Date.now() - aiStart}ms for userId=${userId}`);
  } catch (err) {
    throw createAiError(`AI ${label} generation failed or timed out`);
  }

  try {
    return JSON.parse(response.text);
  } catch {
    throw createAiError("AI returned malformed JSON");
  }
}

function validateAndSanitizeRoadmap(parsed, dependencies = []) {
  if (!parsed || !Array.isArray(parsed.steps) || parsed.steps.length === 0) {
    throw createAiError("AI returned an empty roadmap");
  }

  const seenStepIds = new Set();
  const seenTopicIds = new Set();
  const skillIndexMap = new Map();

  const sanitizedSteps = parsed.steps.map((step, index) => {
    const stepId = typeof step.stepId === "string" ? step.stepId.trim() : "";
    if (!stepId || seenStepIds.has(stepId)) {
      throw createAiError("AI returned missing or duplicate stepId");
    }
    seenStepIds.add(stepId);

    const estimatedHours = Number(step.estimatedHours);
    if (!Number.isFinite(estimatedHours) || estimatedHours < 0) {
      throw createAiError(`Invalid estimatedHours on step ${stepId}`);
    }

    const topics = Array.isArray(step.topics)
      ? step.topics.map((topic, tIdx) => {
          const topicId =
            typeof topic.topicId === "string" && topic.topicId.trim()
              ? topic.topicId.trim()
              : `${stepId}-${tIdx}`;
          if (seenTopicIds.has(topicId)) {
            throw createAiError(`Duplicate topicId: ${topicId}`);
          }
          seenTopicIds.add(topicId);

          return {
            topicId,
            name: String(topic.name || "").trim(),
            points: Array.isArray(topic.points)
              ? topic.points.map((p) => String(p).trim()).filter(Boolean)
              : [],
            status: "NOT_STARTED"
          };
        })
      : [];

    const validResources = sanitizeResources(step.resources, {
      allowedTypes: [...RESOURCE_TYPES, "project"]
    }).map((r) => ({
      resourceId: null,
      ...r
    }));

    if (validResources.length === 0) {
      throw createAiError(`Step ${stepId} has no valid https:// resources`);
    }

    const skillSlug = String(step.skill || "").trim();
    if (skillSlug && !skillIndexMap.has(skillSlug)) {
      skillIndexMap.set(skillSlug, index);
    }

    return {
      stepId,
      sequence: Number.isInteger(step.sequence) && step.sequence >= 1 ? step.sequence : index + 1,
      category: String(step.category || "").trim(),
      title: String(step.title || "").trim(),
      skill: skillSlug,
      level: step.level,
      prerequisites: Array.isArray(step.prerequisites)
        ? step.prerequisites.map((p) => String(p).trim()).filter(Boolean)
        : [],
      estimatedHours,
      status: "NOT_STARTED",
      reason: String(step.reason || "").trim(),
      topics,
      project: {
        title: String(step.project?.title || "").trim(),
        description: String(step.project?.description || "").trim()
      },
      resources: validResources
    };
  });

  
  for (const dep of dependencies) {
    const prereqIdx = skillIndexMap.get(dep.prerequisite);
    const depIdx = skillIndexMap.get(dep.dependent);
    if (prereqIdx !== undefined && depIdx !== undefined && prereqIdx > depIdx) {
      throw createAiError(
        `Invalid prerequisite order: ${dep.prerequisite} must come before ${dep.dependent}`
      );
    }
  }

  return {
    skillGaps: Array.isArray(parsed.skillGaps)
      ? parsed.skillGaps.map((g) => String(g).trim()).filter(Boolean)
      : [],
    steps: sanitizedSteps
  };
}

function buildSkillAnalysis(skills = [], questions = []) {
  const questionStats = new Map();
  for (const q of questions) {
    if (!q.skillSlug) continue;
    const entry = questionStats.get(q.skillSlug) || { total: 0, wrong: 0, name: q.skillName || "" };
    entry.total += 1;
    if (!q.isCorrect) entry.wrong += 1;
    questionStats.set(q.skillSlug, entry);
  }

  if (skills.length > 0) {
    return skills.map((s) => {
      const stats = questionStats.get(s.skillSlug);
      const priority =
        s.status === "LOCKED" || (stats && stats.wrong > 0)
          ? "HIGH"
          : s.status === "NOT_ASSESSED"
          ? "MEDIUM"
          : "LOW";

      return {
        skillSlug: s.skillSlug,
        name: s.name || stats?.name || "",
        categoryName: s.categoryName || "",
        difficultyLevel: s.difficultyLevel || "",
        status: s.status || "NOT_ASSESSED",
        masteryScore: s.masteryScore ?? null,
        confidence: s.confidence ?? null,
        evidenceCount: stats ? stats.total : 0,
        priority
      };
    });
  }

  return Array.from(questionStats.entries()).map(([skillSlug, stats]) => ({
    skillSlug,
    name: stats.name,
    categoryName: "",
    difficultyLevel: "",
    status: "ASSESSED",
    masteryScore: stats.total > 0 ? (stats.total - stats.wrong) / stats.total : null,
    confidence: null,
    evidenceCount: stats.total,
    priority: stats.wrong > 0 ? "HIGH" : "LOW"
  }));
}

async function generateRoadmap({
  userId,
  trackId = null,
  assessmentRef = null,
  requestId = null,
  targetRole,
  studyHoursPerWeek = null,
  assessment = null,
  questions = [],
  skills = [],
  dependencies = []
}) {
  const prompt = `
You are an expert technical career mentor.
Create a personalized, prerequisite-ordered learning roadmap.

Target Role: ${targetRole}
Study Hours Per Week: ${studyHoursPerWeek ?? "Not specified"}
Assessment Summary: ${JSON.stringify(assessment)}
Graded Questions: ${JSON.stringify(questions)}
Skill Graph Status: ${JSON.stringify(skills)}
Skill Dependencies: ${JSON.stringify(dependencies)}

Rules:
- Identify missing or weak skills (e.g. wrong answers or LOCKED skills) as "skillGaps".
- Do NOT treat "NOT_ASSESSED" skills as weak or failed.
- Order "steps" from foundational prerequisites to advanced topics, strictly respecting Skill Dependencies.
- Use sequential stepIds ("step-1", "step-2", ...) and topicIds ("step-1-0", "step-1-1", ...).
- Include 2-3 "topics" per step, each with concise bullet "points".
- Include 2-3 "resources" per step mixing "documentation", "video", and "tutorial" with real, working "https://" URLs (no placeholder or example.com URLs).
- In "reason", briefly explain why this step matters for ${targetRole} given the learner's assessment results.
`;
  const parsed = await callGeminiJson(prompt, roadmapResponseSchema, userId, "roadmap");

  const { skillGaps, steps } = validateAndSanitizeRoadmap(parsed, dependencies);
  const skillAnalysis = buildSkillAnalysis(skills, questions);

  const versionFilter = trackId ? { userId, trackId } : { userId, targetRole };
  const latest = await Roadmap.findOne(versionFilter).sort({ version: -1 });
  const nextVersion = latest ? latest.version + 1 : 1;

  const assessmentSnapshot =
    assessment || questions.length > 0
      ? { ...(assessment || {}), questions }
      : null;

  const savedRoadmap = await Roadmap.create({
    userId,
    trackId,
    targetRole,
    assessmentRef,
    assessment: assessmentSnapshot,
    requestId,
    studyHoursPerWeek,
    status: "ACTIVE",
    version: nextVersion,
    percentComplete: 0,
    generation: {
      model: MODEL_NAME,
      promptVersion: PROMPT_VERSION,
      createdAt: new Date()
    },
    skillAnalysis,
    skillGaps,
    steps
  });

  await Roadmap.updateMany(
    { ...versionFilter, status: "ACTIVE", _id: { $ne: savedRoadmap._id } },
    { $set: { status: "ARCHIVED" } }
  );
    console.log(`[Roadmap] Saved v${nextVersion} (${steps.length} steps) for userId=${userId}`);
  return savedRoadmap;
}

const milestoneAdaptationSchema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    topics: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          topicId: { type: Type.STRING },
          name: { type: Type.STRING },
          reason: { type: Type.STRING },
          keyPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING }
          },
          resources: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                url: { type: Type.STRING },
                type: {
                  type: Type.STRING,
                  enum: RESOURCE_TYPES
                },
                platform: { type: Type.STRING },
                description: { type: Type.STRING }
              },
              required: ["title", "url", "type", "platform", "description"]
            }
          }
        },
        required: ["topicId", "name", "reason", "keyPoints", "resources"]
      }
    },
    checklist: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          itemId: { type: Type.STRING },
          topicId: { type: Type.STRING },
          task: { type: Type.STRING }
        },
        required: ["itemId", "topicId", "task"]
      }
    }
  },
  required: ["summary", "topics", "checklist"]
};

function validateAndSanitizeAdaptation(parsed, existingResourceUrls = []) {
  if (!parsed || !Array.isArray(parsed.topics) || parsed.topics.length === 0) {
    throw createAiError("AI returned no remediation topics");
  }

  const excludedUrls = new Set(
    existingResourceUrls.map((u) => String(u || "").trim()).filter(Boolean)
  );
  const seenTopicIds = new Set();

  const topics = parsed.topics.map((topic, idx) => {
    const rawId = typeof topic.topicId === "string" ? topic.topicId.trim() : "";
    const topicId = rawId && !seenTopicIds.has(rawId) ? rawId : `topic-${idx + 1}`;
    seenTopicIds.add(topicId);

    const name = String(topic.name || "").trim();
    if (!name) {
      throw createAiError(`Remediation topic ${topicId} has empty name`);
    }

    const resources = sanitizeResources(topic.resources, { excludedUrls });
    if (resources.length === 0) {
      throw createAiError(`Remediation topic ${topicId} has no valid https:// resources`);
    }

    return {
      topicId,
      name,
      reason: String(topic.reason || "").trim(),
      keyPoints: Array.isArray(topic.keyPoints)
        ? topic.keyPoints.map((p) => String(p).trim()).filter(Boolean)
        : [],
      resources
    };
  });

  const seenItemIds = new Set();
  const rawChecklist = Array.isArray(parsed.checklist) ? parsed.checklist : [];
  const checklist = rawChecklist
    .filter((item) => item && String(item.task || "").trim())
    .map((item, idx) => {
      const rawId = typeof item.itemId === "string" ? item.itemId.trim() : "";
      const itemId = rawId && !seenItemIds.has(rawId) ? rawId : `check-${idx + 1}`;
      seenItemIds.add(itemId);

      const topicRef = typeof item.topicId === "string" ? item.topicId.trim() : "";
      return {
        itemId,
        topicId: seenTopicIds.has(topicRef) ? topicRef : null,
        task: String(item.task).trim(),
        completed: false
      };
    });

  if (checklist.length === 0) {
    throw createAiError("AI returned an empty remediation checklist");
  }

  return {
    summary: String(parsed.summary || "").trim(),
    topics,
    checklist
  };
}

async function generateMilestoneAdaptation({
  userId,
  skillId = null,
  skillSlug,
  skillName = "",
  attemptId = null,
  requestId = null,
  score = null,
  totalQuestions = 8,
  wrongQuestions = [],
  existingTopics = [],
  existingResourceUrls = []
}) {
  const displaySkill = skillName || skillSlug;
  const prompt = `
You are an expert technical tutor helping a learner who failed a milestone test for a single skill.
Do NOT generate a full multi-step career roadmap.
Generate ONLY a focused conceptual recovery plan for this failed milestone:
1. A short diagnostic summary of what the learner needs to reinforce.
2. A focused list of 2-4 study topics with alternative conceptual resources (different explanations/angles from the static roadmap).
3. A practical step-by-step study checklist to prepare for retaking the milestone test.

Failed Milestone Skill: ${displaySkill} (slug: ${skillSlug})
Score: ${score ?? "Not provided"} / ${totalQuestions}
Questions Answered Incorrectly: ${JSON.stringify(wrongQuestions)}
Existing Static Roadmap Topics for this Skill: ${JSON.stringify(existingTopics)}
Already Seen Resource URLs (DO NOT repeat these URLs): ${JSON.stringify(existingResourceUrls)}

Rules:
- Focus strictly on "${displaySkill}" and the weak concepts shown in the missed questions.
- Use sequential topicIds ("topic-1", "topic-2", ...) and checklist itemIds ("check-1", "check-2", ...).
- For each topic, include 2-4 concise conceptual "keyPoints" and 2-3 alternative "resources" with real, working "https://" URLs (avoid repeating any URL in Already Seen Resource URLs).
- Mix resource types ("video", "tutorial", "documentation", "article", "course") emphasizing clear conceptual intuition and worked examples.
- Create 4-8 concrete, checkable items in "checklist" linked to the relevant "topicId".
`;

  const parsed = await callGeminiJson(prompt, milestoneAdaptationSchema, userId, "milestone-adaptation");
  const { summary, topics, checklist } = validateAndSanitizeAdaptation(parsed, existingResourceUrls);

  const scopeFilter = skillSlug ? { userId, skillSlug } : { userId, skillId };
  const saved = await MilestoneAdaptation.create({
    userId,
    skillId,
    skillSlug,
    skillName: displaySkill,
    attemptId,
    requestId,
    score,
    totalQuestions,
    status: "ACTIVE",
    percentComplete: 0,
    summary,
    topics,
    checklist,
    generation: {
      model: MODEL_NAME,
      promptVersion: ADAPTATION_PROMPT_VERSION,
      createdAt: new Date()
    }
  });

  await MilestoneAdaptation.updateMany(
    { ...scopeFilter, status: "ACTIVE", _id: { $ne: saved._id } },
    { $set: { status: "ARCHIVED" } }
  );

  console.log(`[Adaptation] Saved (${topics.length} topics, ${checklist.length} checklist items) for userId=${userId} skill=${skillSlug}`);
  return saved;
}

module.exports = {
  generateRoadmap,
  generateMilestoneAdaptation,
  validateAndSanitizeAdaptation
};