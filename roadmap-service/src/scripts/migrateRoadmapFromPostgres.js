require("dotenv").config();
const mongoose = require("mongoose");
const { Pool } = require("pg");
const Roadmap = require("../models/Roadmap.js");
const RoadmapProgress = require("../models/RoadmapProgress.js");

async function migrate() {
  const sourcePostgresUrl = process.env.ROADMAP_SOURCE_PG_URL?.trim();
  if (!sourcePostgresUrl) {
    throw new Error("Set ROADMAP_SOURCE_PG_URL to the current gateway PostgreSQL URL");
  }

  const mongoUri = process.env.MONGODB_URI?.trim();
  if (!mongoUri) {
    throw new Error("Set MONGODB_URI to the destination MongoDB connection string in roadmap-service/.env");
  }

  const postgres = new Pool({ connectionString: sourcePostgresUrl });

  try {
    await mongoose.connect(mongoUri);

    const { rows: tracks } = await postgres.query(
      "SELECT id, name, slug, is_active AS active FROM tracks WHERE is_active = TRUE"
    );
    const roadmaps = new Map(tracks.map((track) => [track.id, {
      slug: track.slug, name: track.name, active: track.active, categories: []
    }]));
    const categoryIds = new Map();
    const stepIds = new Map();
    const topicIds = new Map();

    const { rows: categories } = await postgres.query(
      "SELECT id, track_id, title FROM categories ORDER BY id"
    );
    for (const category of categories) {
      const roadmap = roadmaps.get(category.track_id);
      if (!roadmap) continue;
      const document = { id: category.id, title: category.title, steps: [] };
      roadmap.categories.push(document);
      categoryIds.set(category.id, document);
    }

    const { rows: steps } = await postgres.query('SELECT id, category_id, title FROM steps ORDER BY id');
    for (const step of steps) {
      const category = categoryIds.get(step.category_id);
      if (!category) continue;
      const document = { id: step.id, title: step.title, topics: [] };
      category.steps.push(document);
      stepIds.set(step.id, document);
    }

    const { rows: topics } = await postgres.query('SELECT id, step_id, name, points FROM topics ORDER BY "order", id');
    for (const topic of topics) {
      const step = stepIds.get(topic.step_id);
      if (!step) continue;
      const document = { id: topic.id, name: topic.name, points: topic.points || [], resources: [] };
      step.topics.push(document);
      topicIds.set(topic.id, document);
    }

    const { rows: resources } = await postgres.query("SELECT topic_id, type, title, url FROM resources ORDER BY id");
    for (const resource of resources) {
      topicIds.get(resource.topic_id)?.resources.push({ type: resource.type, title: resource.title, url: resource.url });
    }

    for (const roadmap of roadmaps.values()) {
      await Roadmap.replaceOne({ slug: roadmap.slug }, roadmap, { upsert: true });
    }

    const { rows: progress } = await postgres.query(`
      SELECT up.user_id::text AS "userId", tracks.slug AS track,
             up.topic_key AS "topicKey", up.completed_at AS "completedAt"
      FROM user_progress up
      JOIN topics ON topics.id = up.topic_key
      JOIN steps ON steps.id = topics.step_id
      JOIN categories ON categories.id = steps.category_id
      JOIN tracks ON tracks.id = categories.track_id
      WHERE tracks.is_active = TRUE
    `);
    if (progress.length) {
      await RoadmapProgress.bulkWrite(progress.map((item) => ({
        updateOne: {
          filter: { userId: item.userId, track: item.track, topicKey: item.topicKey },
          update: { $setOnInsert: item },
          upsert: true
        }
      })));
    }

    await RoadmapProgress.createIndexes();
    console.log(`Migrated ${roadmaps.size} roadmaps and ${progress.length} progress records to MongoDB.`);
  } finally {
    await postgres.end();
    await mongoose.disconnect();
  }
}

migrate().catch((error) => {
  console.error("Roadmap migration failed:", error.message);
  process.exitCode = 1;
});
