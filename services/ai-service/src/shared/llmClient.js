const OpenAI = require("openai");

const MODEL_NAME = (process.env.GROQ_MODEL || "openai/gpt-oss-20b").trim();
const GROQ_BASE_URL = (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").trim();
const AI_TIMEOUT_MS = 45000;

let cachedClient = null;
let cachedKey = null;

function createAiError(message) {
  const err = new Error(message);
  err.statusCode = 502;
  return err;
}

function getAiClient() {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw createAiError("Server misconfigured: GROQ_API_KEY missing");
  }

  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new OpenAI({ apiKey, baseURL: GROQ_BASE_URL });
    cachedKey = apiKey;
  }
  return cachedClient;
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
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        throw createAiError("AI returned malformed JSON");
      }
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
    label = "ai",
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

module.exports = {
  MODEL_NAME,
  createAiError,
  getAiClient,
  parseJson,
  callGroqJson,
};
