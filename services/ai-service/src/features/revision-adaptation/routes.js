const express = require("express");
const requireUserId = require("../../shared/middleware/requireUserId");
const { validateMilestoneFailedRequest } = require("./validator");
const {
  handleMilestoneFailure,
  getMilestoneAdaptations,
  updateAdaptationChecklist,
} = require("./controller");

const router = express.Router();

// Mounted at /api/roadmaps to preserve the Spring Boot gateway contract
router.post("/milestone-failed", validateMilestoneFailedRequest, handleMilestoneFailure);
router.get("/adaptations/me", requireUserId, getMilestoneAdaptations);
router.patch("/adaptations/:adaptationId/checklist", requireUserId, updateAdaptationChecklist);

module.exports = router;
