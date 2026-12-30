const { text, isValidUserId } = require("../../shared/textUtils");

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
    existingResourceUrls,
  } = req.body || {};

  if (!isValidUserId(userId)) {
    return res.status(400).json({ success: false, message: "Valid userId is required" });
  }

  if (!text(skillSlug) && !text(skillName) && !text(skillId)) {
    return res.status(400).json({
      success: false,
      message: "At least one of skillSlug, skillName, or skillId is required",
    });
  }

  for (const [key, val] of Object.entries({ skillId, skillSlug, skillName, attemptId, requestId })) {
    if (val !== undefined && val !== null && !text(val)) {
      return res.status(400).json({ success: false, message: `${key} must be a non-empty string` });
    }
  }

  if (score !== undefined && score !== null && (typeof score !== "number" || !Number.isFinite(score) || score < 0)) {
    return res.status(400).json({ success: false, message: "score must be a non-negative number" });
  }

  if (totalQuestions !== undefined && totalQuestions !== null && (typeof totalQuestions !== "number" || !Number.isFinite(totalQuestions) || totalQuestions < 1)) {
    return res.status(400).json({ success: false, message: "totalQuestions must be a number >= 1" });
  }

  for (const [key, val] of Object.entries({ wrongQuestions, existingTopics, existingResourceUrls })) {
    if (val !== undefined && val !== null && !Array.isArray(val)) {
      return res.status(400).json({ success: false, message: `${key} must be an array` });
    }
  }

  next();
}

module.exports = {
  validateMilestoneFailedRequest,
};
