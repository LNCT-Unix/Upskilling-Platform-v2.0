const { normalizeDifficulty } = require("../services/aiService.js");

function isNonEmptyString(val) {
  return typeof val === "string" && val.trim().length > 0;
}
//to find userid from post , patch , get all methods , this will work for all
function requireUserId(req, res, next) {
  const rawUserId =
      req.query?.userId ?? req.body?.userId ?? req.headers["x-user-id"];

  if (
      rawUserId === undefined ||
      rawUserId === null ||
      (typeof rawUserId !== "string" && typeof rawUserId !== "number") ||
      !String(rawUserId).trim()
  ) {
    return res.status(400).json({
      success: false,
      message: "Valid userId is required"
    });
  }

  req.userId = String(rawUserId).trim();
  next();
}

function validateMilestoneFailedRequest(req, res, next) {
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
    existingResourceUrls
  } = req.body || {}; //handles if request body is missing

  if (
      userId === undefined ||
      userId === null ||
      (typeof userId !== "string" && typeof userId !== "number") ||
      !String(userId).trim()
  ) {
    return res.status(400).json({
      success: false,
      message: "Valid userId is required"
    });
  }

  if (!isNonEmptyString(skillSlug) && !isNonEmptyString(skillName) && !isNonEmptyString(skillId)) {
    return res.status(400).json({
      success: false,
      message: "At least one of skillSlug, skillName, or skillId is required"
    });
  }

  for (const [key, val] of Object.entries({ skillId, skillSlug, skillName, attemptId, requestId })) {
    if (val !== undefined && val !== null && !isNonEmptyString(val)) {
      return res.status(400).json({
        success: false,
        message: `${key} must be a non-empty string`
      });
    }
  }

  if (
      score !== undefined &&
      score !== null &&
      (typeof score !== "number" || !Number.isFinite(score) || score < 0)
  ) {
    return res.status(400).json({
      success: false,
      message: "score must be a non-negative number"
    });
  }

  if (
      totalQuestions !== undefined &&
      totalQuestions !== null &&
      (typeof totalQuestions !== "number" || !Number.isFinite(totalQuestions) || totalQuestions < 1)
  ) {
    return res.status(400).json({
      success: false,
      message: "totalQuestions must be a number >= 1"
    });
  }

  for (const [key, val] of Object.entries({ wrongQuestions, existingTopics, existingResourceUrls })) {
    if (val !== undefined && val !== null && !Array.isArray(val)) {
      return res.status(400).json({
        success: false,
        message: `${key} must be an array`
      });
    }
  }

  next();
}

const MAX_COUNT = 20;
const text = (value) => (typeof value === "string" ? value.trim() : "");

function reject(res, jobType, jobId, errorMessage) {
  return res.status(400).json({
    jobId: text(jobId) || null,
    jobType,
    status: "FAILED",
    draftPayload: null,
    errorMessage,
  });
}

function parseCount(value, fallback) {
  if (value === undefined || value === null) return fallback;
  return Number.isInteger(value) && value >= 1 && value <= MAX_COUNT ? value : null;
}

function parseSkillsInput(body = {}) {
  const skillCount = parseCount(body.skillCount, 6);
  const existingSkills = body.existingSkills ?? [];

  if (!text(body.trackName)) return { error: "trackName is required" };
  if (skillCount === null) return { error: `skillCount must be an integer from 1 to ${MAX_COUNT}` };
  if (!Array.isArray(existingSkills)) return { error: "existingSkills must be an array" };

  return {
    input: {
      jobId: text(body.jobId) || null,
      mentorId: text(body.mentorId) || null,
      trackName: text(body.trackName),
      trackDescription: text(body.trackDescription),
      prompt: text(body.prompt),
      targetLevel: normalizeDifficulty(body.targetLevel),
      skillCount,
      existingSkills,
    },
  };
}

function parseAssessmentsInput(body = {}) {
  const questionCount = parseCount(body.questionCount, 5);

  if (!text(body.trackName)) return { error: "trackName is required" };
  if (!text(body.skillName)) return { error: "skillName is required" };
  if (questionCount === null) return { error: `questionCount must be an integer from 1 to ${MAX_COUNT}` };

  return {
    input: {
      jobId: text(body.jobId) || null,
      mentorId: text(body.mentorId) || null,
      trackName: text(body.trackName),
      skillName: text(body.skillName),
      skillDescription: text(body.skillDescription),
      difficultyLevel: normalizeDifficulty(body.difficultyLevel),
      prompt: text(body.prompt),
      questionCount,
    },
  };
}

function validateSkillsRequest(req, res, next) {
  const { input, error } = parseSkillsInput(req.body || {});
  if (error) return reject(res, "SKILLS", req.body?.jobId, error);
  req.mentorAiInput = input;
  next();
}

function validateAssessmentsRequest(req, res, next) {
  const { input, error } = parseAssessmentsInput(req.body || {});
  if (error) return reject(res, "ASSESSMENTS", req.body?.jobId, error);
  req.mentorAiInput = input;
  next();
}

module.exports = {
  validateMilestoneFailedRequest,
  requireUserId,
  parseSkillsInput,
  parseAssessmentsInput,
  validateSkillsRequest,
  validateAssessmentsRequest
};
