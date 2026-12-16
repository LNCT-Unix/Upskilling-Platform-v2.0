const MilestoneAdaptation = require("../models/MilestoneAdaptation.js");
const { generateMilestoneAdaptation } = require("./aiService.js");

async function createOrGetMilestoneAdaptation(data) {
  const {
    userId,
    skillId,
    skillSlug,
    skillName,
    attemptId,
    requestId,
    score,
    totalQuestions,
    wrongQuestions,
    existingTopics,
    existingResourceUrls,
  } = data;

  const normalizedUserId = String(userId).trim();
  const normalizedRequestId = requestId ? String(requestId).trim() : null;
  const normalizedAttemptId = attemptId ? String(attemptId).trim() : null;

  // Idempotency check: if Kafka delivers this event twice, return the existing doc!
  if (normalizedRequestId) {
    const existing = await MilestoneAdaptation.findOne({
      userId: normalizedUserId,
      requestId: normalizedRequestId,
    });
    if (existing) return { adaptation: existing, created: false };
  }

  if (normalizedAttemptId) {
    const existing = await MilestoneAdaptation.findOne({
      userId: normalizedUserId,
      attemptId: normalizedAttemptId,
    });
    if (existing) return { adaptation: existing, created: false };
  }

  const normalizedSlug = skillSlug
    ? String(skillSlug).trim()
    : String(skillName || skillId).trim().toLowerCase().replace(/\s+/g, "-");

  const adaptation = await generateMilestoneAdaptation({
    userId: normalizedUserId,
    skillId: skillId ? String(skillId).trim() : null,
    skillSlug: normalizedSlug,
    skillName: skillName ? String(skillName).trim() : "",
    attemptId: normalizedAttemptId,
    requestId: normalizedRequestId,
    score: score ?? null,
    totalQuestions: totalQuestions ?? 8,
    wrongQuestions: wrongQuestions || [],
    existingTopics: existingTopics || [],
    existingResourceUrls: existingResourceUrls || [],
  });

  return { adaptation, created: true };
}

module.exports = { createOrGetMilestoneAdaptation };