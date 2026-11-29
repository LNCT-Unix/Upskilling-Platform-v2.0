const express = require("express");
const router = express.Router();
const {
  validateRoadmapRequest,
  validateMilestoneFailedRequest,
  requireUserId
} = require("../middlewares/validateRoadmapRequest.js");
const {
  createRoadmap,
  getRoadmap,
  getRoadmapHistory,
  updateRoadmapProgress,
  handleMilestoneFailure,
  getMilestoneAdaptations,
  updateAdaptationChecklist
} = require("../controllers/roadmapController.js");
const verifyInternalAuth = require("../middlewares/verifyInternalAuth.js");


router.post("/generate", validateRoadmapRequest, createRoadmap);
router.get("/me" ,requireUserId,getRoadmap )
router.get("/me/history" , requireUserId, getRoadmapHistory)
router.patch("/:roadmapId/progress", requireUserId, updateRoadmapProgress);

router.post("/milestone-failed", validateMilestoneFailedRequest, handleMilestoneFailure);
router.get("/adaptations/me", requireUserId, getMilestoneAdaptations);
router.patch("/adaptations/:adaptationId/checklist", requireUserId, updateAdaptationChecklist);

module.exports = router;