const { isValidUserId } = require("../textUtils");

// Resolves userId injected by the gateway across GET/POST/PATCH requests
function requireUserId(req, res, next) {
  const rawUserId = req.query?.userId ?? req.body?.userId ?? req.headers["x-user-id"];

  if (!isValidUserId(rawUserId)) {
    return res.status(400).json({
      success: false,
      message: "Valid userId is required",
    });
  }

  req.userId = String(rawUserId).trim();
  next();
}

module.exports = requireUserId;
