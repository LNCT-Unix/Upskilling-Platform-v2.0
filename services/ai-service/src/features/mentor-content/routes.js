const express = require("express");
const { validateSkillsRequest, validateAssessmentsRequest } = require("./validator");
const { handleSkillGeneration, handleAssessmentGeneration } = require("./controller");

const router = express.Router();

// HTTP mirrors of mentor.ai.* Kafka topics (mounted at /api/roadmaps)
router.post("/mentor/skills", validateSkillsRequest, handleSkillGeneration);
router.post("/mentor/assessments", validateAssessmentsRequest, handleAssessmentGeneration);

module.exports = router;
