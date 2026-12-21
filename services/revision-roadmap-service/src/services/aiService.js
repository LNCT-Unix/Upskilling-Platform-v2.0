const OpenAI = require("openai");
const MilestoneAdaptation = require("../models/MilestoneAdaptation.js");

const MODEL_NAME = (process.env.GROQ_MODEL || "openai/gpt-oss-20b").trim();
const GROQ_BASE_URL = (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").trim();
const ADAPTATION_PROMPT_VERSION = "milestone-adaptation-v2";
const AI_TIMEOUT_MS = 45000;
const RESOURCE_TYPES = new Set(["video", "tutorial", "documentation", "article", "course"]);

let cachedClient = null;
let cachedKey = null;

function getAiClient() {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) throw createAiError("Server misconfigured: GROQ_API_KEY missing");

  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new OpenAI({ apiKey, baseURL: GROQ_BASE_URL });
    cachedKey = apiKey;
  }
  return cachedClient;
}

function createAiError(message) {
  const err = new Error(message);
  err.statusCode = 502;
  return err;
}

function parseJson(rawText) {
  const cleaned = String(rawText || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw createAiError("AI returned malformed JSON");
  }
}

async function callGroqJson(prompt, userId) {
  const ai = getAiClient();
  const start = Date.now();
  const systemPrompt =
    "You are an expert technical tutor. Respond ONLY with a valid JSON object matching the exact structure shown in the prompt.";

  const request = (useJsonMode) =>
    ai.chat.completions.create(
      {
        model: MODEL_NAME,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
        temperature: 0.2,
        max_tokens: 4096,
        ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
      },
      { signal: AbortSignal.timeout(AI_TIMEOUT_MS) }
    );

  try {
    let completion;
    try {
      completion = await request(true);
    } catch (err) {
      if (err?.status !== 400) throw err;
      console.warn(`[AI] json_object mode rejected (${err.message}); retrying without response_format`);
      completion = await request(false);
    }

    const content = completion?.choices?.[0]?.message?.content;
    console.log(`[AI] Groq (${MODEL_NAME}) responded in ${Date.now() - start}ms for userId=${userId}`);
    return parseJson(content);
  } catch (err) {
    if (err.statusCode === 502) throw err;
    console.error("[AI ERROR] Groq request failed:", {
      message: err.message,
      status: err.status,
      durationMs: Date.now() - start,
      model: MODEL_NAME,
      userId,
    });
    throw createAiError(`AI milestone-adaptation generation failed: ${err.message}`);
  }
}

function sanitizeResources(rawResources, excludedUrls) {
  if (!Array.isArray(rawResources)) return [];

  const valid = rawResources
    .map((r) => {
      const url = typeof r?.url === "string" ? r.url.trim() : "";
      const title = String(r?.title || "").trim();
      if (!title || !url.startsWith("https://")) return null;
      return {
        title,
        url,
        type: RESOURCE_TYPES.has(r.type) ? r.type : "article",
        platform: String(r.platform || "").trim(),
        description: String(r.description || "").trim(),
      };
    })
    .filter(Boolean);

  const fresh = valid.filter((r) => !excludedUrls.has(r.url));
  return fresh.length > 0 ? fresh : valid;
}

function validateAndSanitizeAdaptation(parsed, existingResourceUrls = []) {
  if (!parsed || !Array.isArray(parsed.topics) || parsed.topics.length === 0) {
    throw createAiError("AI returned no remediation topics");
  }

  const excludedUrls = new Set(existingResourceUrls.map((u) => String(u || "").trim()).filter(Boolean));
  const topicIds = new Set();

  const topics = parsed.topics.map((t, i) => {
    const rawId = typeof t?.topicId === "string" ? t.topicId.trim() : "";
    const topicId = rawId && !topicIds.has(rawId) ? rawId : `topic-${i + 1}`;
    topicIds.add(topicId);

    return {
      topicId,
      name: String(t?.name || t?.title || t?.topicName || `Topic ${i + 1}`).trim(),
      reason: String(t?.reason || "").trim(),
      keyPoints: Array.isArray(t?.keyPoints) ? t.keyPoints.map((p) => String(p).trim()).filter(Boolean) : [],
      resources: sanitizeResources(t?.resources, excludedUrls),
    };
  });

  const rawChecklist = Array.isArray(parsed.checklist) ? parsed.checklist : [];
  let checklist = rawChecklist
    .filter((item) => item && String(item.task || "").trim())
    .map((item, i) => {
      const topicRef = typeof item.topicId === "string" ? item.topicId.trim() : "";
      return {
        itemId: typeof item.itemId === "string" && item.itemId.trim() ? item.itemId.trim() : `check-${i + 1}`,
        topicId: topicIds.has(topicRef) ? topicRef : null,
        task: String(item.task).trim(),
        completed: false,
      };
    });

  if (checklist.length === 0) {
    checklist = topics.map((t, i) => ({
      itemId: `check-${i + 1}`,
      topicId: t.topicId,
      task: `Review ${t.name} and practice key concepts`,
      completed: false,
    }));
  }

  return {
    summary: String(parsed.summary || "").trim(),
    topics,
    checklist,
  };
}

function buildPrompt({ displaySkill, skillSlug, score, totalQuestions, wrongQuestions, existingTopics, existingResourceUrls }) {
  return `Create a focused study recovery plan for a learner who failed the "${displaySkill}" (${skillSlug}) milestone (${score}/${totalQuestions}).

Missed questions:
${JSON.stringify(wrongQuestions)}

Existing roadmap topics:
${JSON.stringify(existingTopics)}

Do NOT repeat these URLs:
${JSON.stringify(existingResourceUrls)}

Return a JSON object with this exact shape:
{
  "summary": "Brief diagnostic summary of gaps to reinforce",
  "topics": [
    {
      "topicId": "topic-1",
      "name": "Clear topic name",
      "reason": "Why this topic matters based on missed questions",
      "keyPoints": ["Concise takeaway 1", "Concise takeaway 2"],
      "resources": [
        {
          "title": "Resource title",
          "url": "https://...",
          "type": "video | tutorial | documentation | article | course",
          "platform": "Source name",
          "description": "What the learner will gain"
        }
      ]
    }
  ],
  "checklist": [
    { "itemId": "check-1", "topicId": "topic-1", "task": "Concrete action step" }
  ]
}

Guidelines:
- Include 2-4 focused topics with 2-4 keyPoints and 1-3 real https:// resources each.
- Include 4-6 actionable checklist items linked to a valid topicId.`;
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
  existingResourceUrls = [],
}) {
  const displaySkill = skillName || skillSlug;
  const prompt = buildPrompt({
    displaySkill,
    skillSlug,
    score,
    totalQuestions,
    wrongQuestions,
    existingTopics,
    existingResourceUrls,
  });

  const parsed = await callGroqJson(prompt, userId);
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
      createdAt: new Date(),
    },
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
  validateAndSanitizeAdaptation,
};
