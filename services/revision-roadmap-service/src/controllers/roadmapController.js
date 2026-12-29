const { createOrGetMilestoneAdaptation } = require("../services/adaptationService.js");
const { generateSkills, generateAssessments } = require("../services/aiService.js");
const mongoose = require("mongoose");
const MilestoneAdaptation = require("../models/MilestoneAdaptation.js");

// generate targeted study plan + alternative resources + checklist when a milestone is failed
async function handleMilestoneFailure(req, res) {
  try {
    const { adaptation, created } = await createOrGetMilestoneAdaptation(req.body);
    return res.status(created ? 201 : 200).json({ success: true, data: adaptation });
  } catch (error) {
    console.error("Milestone adaptation error:", error);
    if (error.statusCode === 502) {
      return res.status(502).json({ success: false, message: error.message });
    }
    return res.status(500).json({
      success: false,
      message: "Failed to generate milestone adaptation"
    });
  }
}

// get active milestone adaptation(s) for a user
async function getMilestoneAdaptations(req, res) {
  try {
    const filter = { userId: req.userId };
    if (req.query.includeArchived !== "true") {
      filter.status = "ACTIVE";
    }
    if (req.query.skillSlug) {
      filter.skillSlug = String(req.query.skillSlug).trim();
    }
    if (req.query.skillId) {
      filter.skillId = String(req.query.skillId).trim();
    }

    if (filter.skillSlug || filter.skillId) {
      const adaptation = await MilestoneAdaptation.findOne(filter).sort({ createdAt: -1 });
      if (!adaptation) {
        return res.status(404).json({
          success: false,
          message: "No active milestone adaptation found"
        });
      }
      return res.status(200).json({ success: true, data: adaptation });
    }

    const adaptations = await MilestoneAdaptation.find(filter).sort({ updatedAt: -1 });
    return res.status(200).json({ success: true, data: adaptations });
  } catch (err) {
    console.error("Get milestone adaptations error:", err);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
}

// toggle a checklist item on a milestone adaptation
async function updateAdaptationChecklist(req, res) {
  try {
    const { adaptationId } = req.params;
    const { itemId, completed } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(adaptationId)) {
      return res.status(400).json({ success: false, message: "Invalid adaptationId" });
    }
    if (typeof itemId !== "string" || !itemId.trim()) {
      return res.status(400).json({ success: false, message: "Valid itemId is required" });
    }
    if (typeof completed !== "boolean") {
      return res.status(400).json({ success: false, message: "completed must be a boolean" });
    }

    const adaptation = await MilestoneAdaptation.findOne({
      _id: adaptationId,
      userId: req.userId
    });
    if (!adaptation) {
      return res.status(404).json({ success: false, message: "Milestone adaptation not found" });
    }

    const item = adaptation.checklist.find((c) => c.itemId === itemId.trim());
    if (!item) {
      return res.status(404).json({ success: false, message: "Checklist item not found" });
    }

    item.completed = completed;
    const total = adaptation.checklist.length;
    const done = adaptation.checklist.filter((c) => c.completed).length;
    adaptation.percentComplete = total > 0 ? Math.round((done / total) * 100) : 0;

    await adaptation.save();
    return res.status(200).json({ success: true, data: adaptation });
  } catch (err) {
    console.error("Update adaptation checklist error:", err);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
}

// Responses mirror the gateway's MentorAiCompletedEvent shape
function mentorAiHandler(jobType, generate) {
  return async (req, res) => {
    const { jobId } = req.mentorAiInput;
    try {
      const draftPayload = await generate(req.mentorAiInput);
      return res.status(200).json({ jobId, jobType, status: "COMPLETED", draftPayload, errorMessage: null });
    } catch (error) {
      console.error(`Mentor AI ${jobType} error:`, error);
      const statusCode = error.statusCode === 502 ? 502 : 500;
      return res.status(statusCode).json({
        jobId,
        jobType,
        status: "FAILED",
        draftPayload: null,
        errorMessage: statusCode === 502 ? error.message : "Failed to generate mentor content",
      });
    }
  };
}

const handleSkillGeneration = mentorAiHandler("SKILLS", generateSkills);
const handleAssessmentGeneration = mentorAiHandler("ASSESSMENTS", generateAssessments);

module.exports = {
  handleMilestoneFailure,
  getMilestoneAdaptations,
  updateAdaptationChecklist,
  handleSkillGeneration,
  handleAssessmentGeneration
};
