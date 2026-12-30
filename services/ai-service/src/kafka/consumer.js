const kafka = require("./client");
const TOPICS = require("./topics");
const {
  handleRevisionAdaptationMessage,
  buildCompletedEvent,
} = require("../features/revision-adaptation/kafkaHandler");
const {
  handleMentorAiMessage,
  buildMentorAiCompletedEvent,
} = require("../features/mentor-content/kafkaHandler");

// Keep default group ID unchanged to preserve Kafka offsets after renaming
const consumer = kafka.consumer({
  groupId: process.env.KAFKA_GROUP_ID || "revision-roadmap-group",
  sessionTimeout: 30000,
  heartbeatInterval: 3000,
});

const TOPIC_HANDLERS = new Map([
  [TOPICS.ROADMAP_REVISION_REQUESTED, handleRevisionAdaptationMessage],
  [TOPICS.MENTOR_AI_REQUESTED, handleMentorAiMessage],
]);

async function startConsumer() {
  await consumer.connect();
  const topics = [...TOPIC_HANDLERS.keys()];
  for (const topic of topics) {
    await consumer.subscribe({ topic, fromBeginning: false });
  }
  console.log(`[Kafka] Subscribed to ${topics.join(", ")}`);

  await consumer.run({
    eachMessage: async ({ topic, partition, message, heartbeat }) => {
      const handler = TOPIC_HANDLERS.get(topic);
      if (!handler) {
        console.warn(`[Kafka] No handler registered for topic=${topic}; skipping message`);
        return;
      }

      const heartbeatTimer = setInterval(() => {
        heartbeat().catch(() => {});
      }, 5000);
      try {
        await handler({ partition, message });
      } finally {
        clearInterval(heartbeatTimer);
      }
    },
  });
}

async function stopConsumer() {
  await consumer.disconnect();
}

module.exports = {
  startConsumer,
  stopConsumer,
  handleRevisionAdaptationMessage,
  handleMentorAiMessage,
  buildCompletedEvent,
  buildMentorAiCompletedEvent,
};
