const OpenAI = require("openai");
const MilestoneAdaptation = require("../models/MilestoneAdaptation.js");

const MODEL_NAME = (process.env.GROQ_MODEL || "openai/gpt-oss-20b").trim();
const GROQ_BASE_URL = (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").trim();
const ADAPTATION_PROMPT_VERSION = "milestone-adaptation-v1";
const AI_TIMEOUT_MS = 45000;

let cachedAiClient = null;
let cachedApiKey = null;

function getAiClient() {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw createAiError("Server misconfigured: GROQ_API_KEY missing");
  }

  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedAiClient = new OpenAI({ apiKey, baseURL: GROQ_BASE_URL });
    cachedApiKey = apiKey;
  }

  return cachedAiClient;
}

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

async function callGroqJson(prompt, schema, userId, label) {
  const ai = getAiClient();
  const aiStart = Date.now();
  const baseInstructions =
    "You are an expert technical tutor. Respond strictly with valid JSON matching the requested schema. Top-level keys must be summary (string), topics (array), and checklist (flat array of {itemId, topicId, task} objects).";

  const sendRequest = (formatConfig, instructions) =>
    ai.responses.create(
      {
        model: MODEL_NAME,
        instructions,
        input: prompt,
        temperature: 0.2,
        max_output_tokens: 4096,
        reasoning: { effort: "low" },
        text: { format: formatConfig }
      },
      { signal: AbortSignal.timeout(AI_TIMEOUT_MS) }
    );

  let response;
  try {
    try {
      response = await sendRequest(
        { type: "json_schema", name: "milestone_adaptation", strict: false, schema },
        baseInstructions
      );
    } catch (firstErr) {
      if (firstErr?.code !== "json_validate_failed") throw firstErr;
      console.warn(`[AI] Groq schema validation failed for ${label}; retrying with json_object`);
      response = await sendRequest(
        { type: "json_object" },
        `${baseInstructions}\n\nJSON Schema:\n${JSON.stringify(schema)}`
      );
    }
    console.log(`[AI] Groq (${MODEL_NAME}) ${label} responded in ${Date.now() - aiStart}ms for userId=${userId}`);
  } catch (err) {
    console.error("[AI ERROR] Groq request failed:", {
      message: err.message,
      name: err.name,
      status: err.status,
      code: err.code,
      durationMs: Date.now() - aiStart,
      model: MODEL_NAME,
      userId
    });

    throw createAiError(
        `AI ${label} generation failed: ${err.message}`
    );
  }

  try {
    if (!response?.output_text) {
      throw new Error("Empty response output_text");
    }
    return JSON.parse(response.output_text);
  } catch {
    throw createAiError("AI returned malformed JSON");
  }
}

const milestoneAdaptationSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    topics: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          topicId: { type: "string" },
          name: { type: "string" },
          reason: { type: "string" },
          keyPoints: {
            type: "array",
            items: { type: "string" }
          },
          resources: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                title: { type: "string" },
                url: { type: "string" },
                type: {
                  type: "string",
                  description: `One of: ${RESOURCE_TYPES.join(", ")}`
                },
                platform: { type: "string" },
                description: { type: "string" }
              },
              required: ["title", "url", "type", "platform", "description"]
            }
          }
        },
        required: ["topicId", "name", "reason", "keyPoints", "resources"]
      }
    },
    checklist: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          itemId: { type: "string" },
          topicId: { type: "string" },
          task: { type: "string" }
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
  const rawChecklistInput = Array.isArray(parsed.checklist) ? parsed.checklist : [];
  const rawChecklist =
    rawChecklistInput.length === 1 && Array.isArray(rawChecklistInput[0]?.checklist)
      ? rawChecklistInput[0].checklist
      : rawChecklistInput;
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
Score: ${score } / ${totalQuestions}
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

  const parsed = await callGroqJson(prompt, milestoneAdaptationSchema, userId, "milestone-adaptation");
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
  generateMilestoneAdaptation,
  validateAndSanitizeAdaptation
};
