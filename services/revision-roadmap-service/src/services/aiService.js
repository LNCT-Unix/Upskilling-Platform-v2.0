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

async function callGroqJson(prompt, userId, options = {}) {
  const ai = getAiClient();
  const start = Date.now();
  const {
    systemPrompt = "You are an expert technical tutor. Respond ONLY with a valid JSON object matching the exact structure shown in the prompt.",
    maxTokens = 4096,
    label = "milestone-adaptation",
  } = options;

  const request = (useJsonMode) =>
      ai.chat.completions.create(
          {
            model: MODEL_NAME,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: prompt },
            ],
            temperature: 0.2,
            max_tokens: maxTokens,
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
    throw createAiError(`AI ${label} generation failed: ${err.message}`);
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

// ---- Mentor panel: skill and assessment generation ----

const DIFFICULTY_LEVELS = new Set(["BEGINNER", "INTERMEDIATE", "ADVANCED"]);
const OPTION_KEYS = ["A", "B", "C", "D", "E", "F"];
const MENTOR_AI_OPTIONS = {
  systemPrompt:
      "You are an expert curriculum designer and assessment author. Respond ONLY with a valid JSON object matching the exact structure shown in the prompt.",
  maxTokens: 8192,
  label: "mentor content",
};

const text = (value) => (typeof value === "string" ? value.trim() : "");

function normalizeDifficulty(value, fallback = "BEGINNER") {
  const level = text(value).toUpperCase();
  return DIFFICULTY_LEVELS.has(level) ? level : fallback;
}

// lowercase kebab-case; keeps "C", "C++" and "C#" distinct
function slugify(value) {
  return text(value)
      .toLowerCase()
      .replace(/\+/g, " plus ")
      .replace(/#/g, " sharp ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
}

function buildSkillGenerationPrompt({ trackName, trackDescription, prompt, targetLevel, skillCount, existingSkills }) {
  return `Design ${skillCount} new skills for the learning track "${trackName}".

Track description: ${trackDescription || "(none)"}
Mentor instructions: ${prompt || "(none)"}
Target level: ${targetLevel}

Skills already in the track (do NOT repeat them; you may use their slugs as prerequisites):
${JSON.stringify(existingSkills)}

Return a JSON object with this exact shape:
{
  "skills": [
    {
      "name": "Skill name",
      "slug": "skill-name",
      "description": "What the learner will be able to do",
      "difficultyLevel": "BEGINNER | INTERMEDIATE | ADVANCED",
      "sortOrder": 1,
      "prerequisiteSlugs": []
    }
  ]
}

Guidelines:
- Names and slugs must be unique; slugs are lowercase kebab-case.
- prerequisiteSlugs may only use slugs of existing skills or of other skills in this response.
- No skill may depend on itself, and prerequisites must never form a cycle.`;
}

function buildAssessmentGenerationPrompt({ trackName, skillName, skillDescription, difficultyLevel, questionCount, prompt }) {
  return `Write ${questionCount} multiple-choice questions assessing the skill "${skillName}" in the track "${trackName}".

Skill description: ${skillDescription || "(none)"}
Difficulty level: ${difficultyLevel}
Mentor instructions: ${prompt || "(none)"}

Return a JSON object with this exact shape:
{
  "questions": [
    {
      "questionText": "Question",
      "questionType": "MCQ",
      "options": { "A": "...", "B": "...", "C": "...", "D": "..." },
      "correctAnswer": "B",
      "explanation": "Why the answer is correct",
      "difficulty": "BEGINNER | INTERMEDIATE | ADVANCED",
      "difficultyParameter": 0.0
    }
  ]
}

Guidelines:
- Exactly one option is correct; correctAnswer is its letter.
- Vary which letter is correct.
- difficultyParameter is the IRT b-parameter, a number from -2.0 (easy) to 2.0 (hard).`;
}

// drops any prerequisite that would close a loop
function removeCycles(skills) {
  const graph = new Map(skills.map((s) => [s.slug, []]));
  const reaches = (from, target, seen = new Set()) => {
    if (from === target) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (graph.get(from) || []).some((next) => reaches(next, target, seen));
  };

  for (const skill of skills) {
    for (const prerequisite of skill.prerequisiteSlugs) {
      if (!reaches(prerequisite, skill.slug)) graph.get(skill.slug).push(prerequisite);
    }
    skill.prerequisiteSlugs = graph.get(skill.slug);
  }
}

function sanitizeSkills(parsed, existingSkills = [], limit = Infinity) {
  if (!Array.isArray(parsed?.skills)) throw createAiError("AI returned no skills");

  // maps any way a prerequisite might be written to the slug we actually use
  const aliases = new Map();
  const takenNames = new Set();
  const takenSlugs = new Set();

  for (const existing of existingSkills) {
    const slug = text(existing?.slug) || slugify(existing?.name);
    if (!slug) continue;
    takenSlugs.add(slug);
    takenNames.add(text(existing?.name).toLowerCase());
    aliases.set(slugify(slug), slug);
  }

  const accepted = [];
  for (const raw of parsed.skills) {
    if (accepted.length >= limit) break;
    const name = text(raw?.name);
    const slug = slugify(raw?.slug) || slugify(name);
    if (!name || !slug || takenNames.has(name.toLowerCase()) || takenSlugs.has(slug)) continue;

    takenNames.add(name.toLowerCase());
    takenSlugs.add(slug);
    aliases.set(slugify(slug), slug);
    accepted.push({ raw, name, slug });
  }

  if (accepted.length === 0) throw createAiError("AI returned no new valid skills");

  const skills = accepted.map(({ raw, name, slug }, i) => {
    const wanted = Array.isArray(raw.prerequisiteSlugs) ? raw.prerequisiteSlugs : [];
    const prerequisiteSlugs = wanted
        .map((p) => aliases.get(slugify(p)))
        .filter((p) => p && p !== slug);

    return {
      name,
      slug,
      description: text(raw.description),
      difficultyLevel: normalizeDifficulty(raw.difficultyLevel),
      sortOrder: Number.isInteger(raw.sortOrder) ? raw.sortOrder : i + 1,
      prerequisiteSlugs: [...new Set(prerequisiteSlugs)],
    };
  });

  removeCycles(skills);
  return skills;
}

// returns options as { A, B, ... } plus the letter of the correct one, or null
function normalizeQuestionOptions(rawOptions, rawAnswer) {
  if (!rawOptions || typeof rawOptions !== "object") return null;

  const entries = Array.isArray(rawOptions)
      ? rawOptions.map((value, i) => [OPTION_KEYS[i], value])
      : Object.entries(rawOptions);
  const cleaned = entries.map(([key, value]) => [key, String(value ?? "").trim()]);
  const values = cleaned.map(([, value]) => value.toLowerCase());

  if (cleaned.length < 2 || cleaned.length > OPTION_KEYS.length) return null;
  if (values.some((v) => !v) || new Set(values).size !== values.length) return null;

  const answer = String(rawAnswer ?? "").trim().toLowerCase();
  if (!answer) return null;

  // match the option text first, then the original key
  let index = values.indexOf(answer);
  if (index === -1) index = cleaned.findIndex(([key]) => String(key).toLowerCase() === answer);
  if (index === -1) return null;

  return {
    options: Object.fromEntries(cleaned.map(([, value], i) => [OPTION_KEYS[i], value])),
    correctAnswer: OPTION_KEYS[index],
  };
}

function sanitizeQuestions(parsed, defaultDifficulty = "BEGINNER", limit = Infinity) {
  if (!Array.isArray(parsed?.questions)) throw createAiError("AI returned no questions");

  const seen = new Set();
  const questions = [];

  for (const raw of parsed.questions) {
    if (questions.length >= limit) break;
    const questionText = text(raw?.questionText);
    const choice = normalizeQuestionOptions(raw?.options, raw?.correctAnswer);
    if (!questionText || !choice || seen.has(questionText.toLowerCase())) continue;
    seen.add(questionText.toLowerCase());

    const b = Number(raw.difficultyParameter);
    questions.push({
      questionText,
      questionType: "MCQ",
      ...choice,
      explanation: text(raw.explanation),
      difficulty: normalizeDifficulty(raw.difficulty, defaultDifficulty),
      difficultyParameter: Number.isFinite(b) ? Math.min(2, Math.max(-2, b)) : 0,
    });
  }

  if (questions.length === 0) throw createAiError("AI returned no valid questions");
  return questions;
}

async function generateSkills(input) {
  const parsed = await callGroqJson(buildSkillGenerationPrompt(input), input.mentorId, MENTOR_AI_OPTIONS);
  return {
    editable: true,
    autoPublished: false,
    skills: sanitizeSkills(parsed, input.existingSkills, input.skillCount),
  };
}

async function generateAssessments(input) {
  const parsed = await callGroqJson(buildAssessmentGenerationPrompt(input), input.mentorId, MENTOR_AI_OPTIONS);
  return { questions: sanitizeQuestions(parsed, input.difficultyLevel, input.questionCount) };
}

module.exports = {
  generateMilestoneAdaptation,
  validateAndSanitizeAdaptation,
  generateSkills,
  generateAssessments,
  normalizeDifficulty,
};
