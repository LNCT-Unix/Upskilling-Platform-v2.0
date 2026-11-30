const { generateMilestoneAdaptation } = require("../services/aiService.js");
const mongoose = require("mongoose");
const MilestoneAdaptation = require("../models/MilestoneAdaptation.js");

// generate targeted study plan + alternative resources + checklist when a milestone is failed
async function handleMilestoneFailure(req, res) {
  try {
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
    } = req.body;

    const normalizedUserId = String(userId).trim();
    const normalizedRequestId = requestId ? String(requestId).trim() : null;
    const normalizedAttemptId = attemptId ? String(attemptId).trim() : null;

    if (normalizedRequestId) {
      const existingByReq = await MilestoneAdaptation.findOne({
        userId: normalizedUserId,
        requestId: normalizedRequestId
      });
      if (existingByReq) {
        return res.status(200).json({ success: true, data: existingByReq });
      }
    }

    if (normalizedAttemptId) {
      const existingByAttempt = await MilestoneAdaptation.findOne({
        userId: normalizedUserId,
        attemptId: normalizedAttemptId
      });
      if (existingByAttempt) {
        return res.status(200).json({ success: true, data: existingByAttempt });
      }
    }

    const normalizedSlug = skillSlug
      ? String(skillSlug).trim()
      : String(skillName || skillId).trim().toLowerCase().replace(/\s+/g, "-");

    const adaptation = await generateMilestoneAdaptation({
      userId: normalizedUserId,
      skillId: skillId ? String(skillId).trim() : null,
      skillSlug: normalizedSlug,
      skillName: skillName ? String(skillName).trim() : "",
      attemptId: normalizedAttemptId,
      requestId: normalizedRequestId,
      score: score ?? null,
      totalQuestions: totalQuestions ?? 8,
      wrongQuestions: wrongQuestions || [],
      existingTopics: existingTopics || [],
      existingResourceUrls: existingResourceUrls || []
    });

    return res.status(201).json({ success: true, data: adaptation });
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

module.exports = {
  handleMilestoneFailure,
  getMilestoneAdaptations,
  updateAdaptationChecklist
};
