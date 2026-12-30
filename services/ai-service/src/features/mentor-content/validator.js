const { text, normalizeDifficulty } = require("../../shared/textUtils");

const MAX_COUNT = 20;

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

function reject(res, jobType, jobId, errorMessage) {
  return res.status(400).json({
    jobId: text(jobId) || null,
    jobType,
    status: "FAILED",
    draftPayload: null,
    errorMessage,
  });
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
  parseSkillsInput,
  parseAssessmentsInput,
  validateSkillsRequest,
  validateAssessmentsRequest,
};
