const { GoogleGenAI, Type } = require("@google/genai");
const MilestoneAdaptation = require("../models/MilestoneAdaptation.js");
const Roadmap = require("../models/Roadmap.js");

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const ADAPTATION_PROMPT_VERSION = "milestone-adaptation-v1";
const AI_TIMEOUT_MS = 45000;

const RESOURCE_TYPES = ["video", "tutorial", "documentation", "article", "course"];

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

async function getExistingRoadmap(skillName) {
  const roadmaps = await Roadmap.find({ active: true }).select("categories").lean();
  const steps = roadmaps.flatMap((roadmap) => roadmap.categories.flatMap((category) => category.steps))
    .sort((a, b) => a.id - b.id);
  const name = String(skillName || "").trim().toLowerCase();
  const step = steps.find((item) => item.title.toLowerCase() === name)
    || steps.find((item) => name.startsWith(item.title.toLowerCase()));
  const topics = step?.topics || [];
  return {
    topics: topics.map(({ name: topicName, points }) => ({ name: topicName, points })),
    resourceUrls: topics.flatMap((topic) => (topic.resources || []).map((resource) => resource.url))
  };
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
  wrongQuestions = []
}) {
  const displaySkill = skillName || skillSlug;
  const existing = await getExistingRoadmap(skillName);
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
Existing Static Roadmap Topics for this Skill: ${JSON.stringify(existing.topics)}
Already Seen Resource URLs (DO NOT repeat these URLs): ${JSON.stringify(existing.resourceUrls)}

Rules:
- Focus strictly on "${displaySkill}" and the weak concepts shown in the missed questions.
- Use sequential topicIds ("topic-1", "topic-2", ...) and checklist itemIds ("check-1", "check-2", ...).
- For each topic, include 2-4 concise conceptual "keyPoints" and 2-3 alternative "resources" with real, working "https://" URLs (avoid repeating any URL in Already Seen Resource URLs).
- Mix resource types ("video", "tutorial", "documentation", "article", "course") emphasizing clear conceptual intuition and worked examples.
- Create 4-8 concrete, checkable items in "checklist" linked to the relevant "topicId".
`;

  const parsed = await callGeminiJson(prompt, milestoneAdaptationSchema, userId, "milestone-adaptation");
  const { summary, topics, checklist } = validateAndSanitizeAdaptation(parsed, existing.resourceUrls);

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
  generateMilestoneAdaptation,
  validateAndSanitizeAdaptation
};
