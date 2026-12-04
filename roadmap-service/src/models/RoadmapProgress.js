const mongoose = require("mongoose");

const roadmapProgressSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  track: { type: String, required: true },
  topicKey: { type: String, required: true },
  completedAt: { type: Date, default: Date.now }
}, { collection: "roadmap_progress" });

roadmapProgressSchema.index({ userId: 1, track: 1, topicKey: 1 }, { unique: true });

module.exports = mongoose.model("RoadmapProgress", roadmapProgressSchema);
