const express = require("express");
const router = express.Router();
const {
  validateMilestoneFailedRequest,
  requireUserId,
  validateSkillsRequest,
  validateAssessmentsRequest
} = require("../middlewares/validateRoadmapRequest.js");
const {
  handleMilestoneFailure,
  getMilestoneAdaptations,
  updateAdaptationChecklist,
  handleSkillGeneration,
  handleAssessmentGeneration
} = require("../controllers/roadmapController.js");

router.post("/milestone-failed", validateMilestoneFailedRequest, handleMilestoneFailure);
router.get("/adaptations/me", requireUserId, getMilestoneAdaptations);
router.patch("/adaptations/:adaptationId/checklist", requireUserId, updateAdaptationChecklist);

router.post("/mentor/skills", validateSkillsRequest, handleSkillGeneration);
router.post("/mentor/assessments", validateAssessmentsRequest, handleAssessmentGeneration);

module.exports = router;
