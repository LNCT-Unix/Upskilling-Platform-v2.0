const Roadmap = require("../models/Roadmap.js");
const RoadmapProgress = require("../models/RoadmapProgress.js");

async function getStructure(req, res) {
  const roadmap = await Roadmap.findOne({ slug: req.query.track || "backend-development", active: true }).lean();
  if (!roadmap) return res.status(404).json({ success: false, message: "Roadmap not found" });
  return res.json({ categories: roadmap.categories });
}

async function getProgress(req, res) {
  const track = req.query.track || "backend-development";
  return res.json({ completed: await completedTopics(req.userId, track) });
}

async function updateProgress(req, res) {
  const track = req.query.track || "backend-development";
  const topicKey = req.params.topicKey;
  if (typeof req.body?.done !== "boolean") {
    return res.status(400).json({ success: false, message: "done must be a boolean" });
  }

  const roadmap = await Roadmap.findOne({ slug: track, active: true }).select("categories.steps.topics.id").lean();
  const topicExists = roadmap?.categories.some((category) =>
    category.steps.some((step) => step.topics.some((topic) => topic.id === topicKey))
  );
  if (!topicExists) return res.status(404).json({ success: false, message: `Topic not found in track ${track}: ${topicKey}` });

  if (req.body.done) {
    await RoadmapProgress.updateOne(
      { userId: req.userId, track, topicKey },
      { $setOnInsert: { userId: req.userId, track, topicKey, completedAt: new Date() } },
      { upsert: true }
    );
  } else {
    await RoadmapProgress.deleteOne({ userId: req.userId, track, topicKey });
  }
  return res.json({ completed: await completedTopics(req.userId, track) });
}

async function completedTopics(userId, track) {
  const records = await RoadmapProgress.find({ userId, track }).sort({ topicKey: 1 }).select("topicKey -_id").lean();
  return records.map((record) => record.topicKey);
}

async function getResources(req, res) {
  const track = req.query.track;
  const filter = track
    ? { slug: track, active: true }
    : { active: true, "categories.steps.topics.id": req.params.topicKey };
  const roadmap = await Roadmap.findOne(filter).select("categories").lean();
  const topic = roadmap?.categories.flatMap((category) => category.steps)
    .flatMap((step) => step.topics).find((item) => item.id === req.params.topicKey);
  if (!topic) return res.status(404).json({ success: false, message: `Topic not found: ${req.params.topicKey}` });

  const type = normalizeType(req.query.type);
  const resources = type === "all" ? topic.resources : topic.resources.filter((resource) => resource.type === type);
  return res.json(resources.map(({ title, url }) => ({ title, url })));
}

function normalizeType(value = "") {
  const type = value.trim().toLowerCase();
  if (!type || type === "all") return "all";
  if (["video", "videos", "youtube"].includes(type)) return "videos";
  if (["doc", "docs", "documentation"].includes(type)) return "docs";
  if (["course", "courses", "online_resource"].includes(type)) return "courses";
  return "none";
}

module.exports = { getStructure, getProgress, updateProgress, getResources };
