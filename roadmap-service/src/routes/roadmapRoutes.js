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
const roadmapPage = require("../controllers/roadmapPageController.js");

router.get("/page", roadmapPage.getStructure);
router.get("/page/progress", requireUserId, roadmapPage.getProgress);
router.put("/page/progress/:topicKey", requireUserId, roadmapPage.updateProgress);
router.get("/page/topics/:topicKey/resources", roadmapPage.getResources);
router.post("/milestone-failed", validateMilestoneFailedRequest, handleMilestoneFailure);
router.get("/adaptations/me", requireUserId, getMilestoneAdaptations);
router.patch("/adaptations/:adaptationId/checklist", requireUserId, updateAdaptationChecklist);

router.use((error, req, res, next) => {
  console.error("Roadmap request failed:", error.message);
  res.status(error.statusCode || 500).json({
    success: false,
    message: error.statusCode ? error.message : "Internal server error"
  });
});

module.exports = router;
