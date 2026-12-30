const MilestoneAdaptation = require("./model");
const { MODEL_NAME, callGroqJson } = require("../../shared/llmClient");
const { slugify } = require("../../shared/textUtils");
const { ADAPTATION_PROMPT_VERSION, buildAdaptationPrompt } = require("./prompt");
const { validateAndSanitizeAdaptation } = require("./sanitize");

async function findExistingAdaptation(userId, requestId, attemptId) {
  if (requestId) {
    const byRequest = await MilestoneAdaptation.findOne({ userId, requestId });
    if (byRequest) return byRequest;
  }
  if (attemptId) {
    const byAttempt = await MilestoneAdaptation.findOne({ userId, attemptId });
    if (byAttempt) return byAttempt;
  }
  return null;
}

async function createOrGetMilestoneAdaptation(data) {
  const userId = String(data.userId).trim();
  const requestId = data.requestId ? String(data.requestId).trim() : null;
  const attemptId = data.attemptId ? String(data.attemptId).trim() : null;

  // Idempotency check: return existing doc if Kafka/HTTP delivers twice
  const existing = await findExistingAdaptation(userId, requestId, attemptId);
  if (existing) return { adaptation: existing, created: false };

  const skillId = data.skillId ? String(data.skillId).trim() : null;
  const skillSlug = data.skillSlug ? String(data.skillSlug).trim() : slugify(data.skillName || data.skillId);
  const skillName = data.skillName ? String(data.skillName).trim() : "";
  const displaySkill = skillName || skillSlug;
  const score = data.score ?? null;
  const totalQuestions = data.totalQuestions ?? 8;

  const prompt = buildAdaptationPrompt({
    displaySkill,
    skillSlug,
    score,
    totalQuestions,
    wrongQuestions: data.wrongQuestions || [],
    existingTopics: data.existingTopics || [],
    existingResourceUrls: data.existingResourceUrls || [],
  });
  const parsed = await callGroqJson(prompt, userId, { label: "milestone-adaptation" });
  const { summary, topics, checklist } = validateAndSanitizeAdaptation(
    parsed,
    data.existingResourceUrls || []
  );

  let saved;
  try {
    saved = await MilestoneAdaptation.create({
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
  } catch (err) {
    // Handle concurrent duplicate creation races via unique partial indexes
    if (err?.code === 11000) {
      const winner = await findExistingAdaptation(userId, requestId, attemptId);
      if (winner) return { adaptation: winner, created: false };
    }
    throw err;
  }

  const scopeFilter = skillSlug ? { userId, skillSlug } : { userId, skillId };
  await MilestoneAdaptation.updateMany(
    { ...scopeFilter, status: "ACTIVE", _id: { $ne: saved._id } },
    { $set: { status: "ARCHIVED" } }
  );

  console.log(
    `[Adaptation] Saved (${topics.length} topics, ${checklist.length} checklist items) for userId=${userId} skill=${skillSlug}`
  );
  return { adaptation: saved, created: true };
}

module.exports = { createOrGetMilestoneAdaptation };
