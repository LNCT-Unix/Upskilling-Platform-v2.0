const express = require("express");
const router = express.Router();
const {
  validateMilestoneFailedRequest,
  requireUserId
} = require("../middlewares/validateRoadmapRequest.js");
const {
  handleMilestoneFailure,
  getMilestoneAdaptations,
  updateAdaptationChecklist
} = require("../controllers/roadmapController.js");

router.post("/milestone-failed", validateMilestoneFailedRequest, handleMilestoneFailure);
router.get("/adaptations/me", requireUserId, getMilestoneAdaptations);
router.patch("/adaptations/:adaptationId/checklist", requireUserId, updateAdaptationChecklist);

module.exports = router;
