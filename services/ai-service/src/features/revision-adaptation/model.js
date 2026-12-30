const mongoose = require("mongoose");

const resourceSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ["video", "tutorial", "documentation", "article", "course"],
      required: true,
    },
    platform: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },
  },
  { _id: false }
);

const studyTopicSchema = new mongoose.Schema(
  {
    topicId: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    reason: { type: String, default: "", trim: true },
    keyPoints: { type: [String], default: [] },
    resources: { type: [resourceSchema], default: [] },
  },
  { _id: false }
);

const checklistItemSchema = new mongoose.Schema(
  {
    itemId: { type: String, required: true, trim: true },
    topicId: { type: String, default: null, trim: true },
    task: { type: String, required: true, trim: true },
    completed: { type: Boolean, default: false },
  },
  { _id: false }
);

const milestoneAdaptationSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    skillId: { type: String, default: null, index: true },
    skillSlug: { type: String, required: true, trim: true, index: true },
    skillName: { type: String, default: "", trim: true },
    attemptId: { type: String, default: null },
    requestId: { type: String, default: null },
    score: { type: Number, default: null, min: 0 },
    totalQuestions: { type: Number, default: 8, min: 1 },
    status: {
      type: String,
      enum: ["ACTIVE", "ARCHIVED"],
      default: "ACTIVE",
    },
    percentComplete: { type: Number, default: 0, min: 0, max: 100 },
    summary: { type: String, default: "", trim: true },
    topics: { type: [studyTopicSchema], default: [] },
    checklist: { type: [checklistItemSchema], default: [] },
    generation: {
      model: { type: String, default: "" },
      promptVersion: { type: String, default: "" },
      createdAt: { type: Date, default: Date.now },
    },
  },
  { timestamps: true, collection: "milestone_adaptations" }
);

milestoneAdaptationSchema.index({ userId: 1, skillSlug: 1, status: 1 });
milestoneAdaptationSchema.index(
  { userId: 1, requestId: 1 },
  {
    unique: true,
    partialFilterExpression: { requestId: { $type: "string" } },
  }
);
milestoneAdaptationSchema.index(
  { userId: 1, attemptId: 1 },
  {
    unique: true,
    partialFilterExpression: { attemptId: { $type: "string" } },
  }
);

module.exports = mongoose.model("MilestoneAdaptation", milestoneAdaptationSchema);
