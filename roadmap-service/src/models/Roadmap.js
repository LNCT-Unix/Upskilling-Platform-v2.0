const mongoose = require("mongoose");

const resourceSchema = new mongoose.Schema({ type: String, title: String, url: String }, { _id: false });
const topicSchema = new mongoose.Schema({
  id: String,
  name: String,
  points: [String],
  resources: [resourceSchema]
}, { _id: false });
const stepSchema = new mongoose.Schema({ id: Number, title: String, topics: [topicSchema] }, { _id: false });
const categorySchema = new mongoose.Schema({ id: Number, title: String, steps: [stepSchema] }, { _id: false });

const roadmapSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  active: { type: Boolean, default: true },
  categories: [categorySchema]
}, { timestamps: true, collection: "roadmaps" });

module.exports = mongoose.model("Roadmap", roadmapSchema);
