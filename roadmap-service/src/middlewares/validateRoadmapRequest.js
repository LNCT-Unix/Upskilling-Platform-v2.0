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

module.exports = {
  validateMilestoneFailedRequest,
  requireUserId
};
