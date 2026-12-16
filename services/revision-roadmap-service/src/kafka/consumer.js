const kafka = require("./client");
const TOPICS = require("./topics");
const { publishEvent } = require("./producer");
const { createOrGetMilestoneAdaptation } = require("../services/adaptationService");

const consumer = kafka.consumer({
  groupId: process.env.KAFKA_GROUP_ID || "revision-roadmap-group",
});

async function startConsumer() {
  await consumer.connect();
  await consumer.subscribe({ topic: TOPICS.ROADMAP_REVISION_REQUESTED, fromBeginning: false });
  console.log(`[Kafka] Subscribed to ${TOPICS.ROADMAP_REVISION_REQUESTED}`);

  await consumer.run({
    eachMessage: async ({ topic, partition, message }) => {
      const rawValue = message.value?.toString();
      if (!rawValue) return;

      let event;
      try {
        event = JSON.parse(rawValue);
      } catch (err) {
        console.error("[Kafka] Invalid JSON, moving to DLT:", err.message);
        await publishEvent(TOPICS.ROADMAP_REVISION_REQUESTED_DLT, "invalid-json", "dlq.parse_error", {
          rawValue,
          error: err.message,
        });
        return; // Don't throw — invalid JSON will never succeed on retry
      }

      const payload = event.payload || event; // Supports wrapped or plain JSON while testing
      if (!payload.userId || (!payload.skillSlug && !payload.skillName && !payload.skillId)) {
        console.error("[Kafka] Missing required fields, moving to DLT");
        await publishEvent(TOPICS.ROADMAP_REVISION_REQUESTED_DLT, payload.userId || "unknown", "dlq.validation_error", {
          event,
        });
        return;
      }

      try {
        const { adaptation, created } = await createOrGetMilestoneAdaptation({
          ...payload,
          requestId: payload.requestId || event.eventId,
        });

        console.log(
          `[Kafka] ${created ? "Created" : "Reused"} adaptation=${adaptation._id} (partition=${partition})`
        );

        if (created) {
          await publishEvent(
            TOPICS.ROADMAP_REVISION_COMPLETED,
            payload.userId,
            "roadmap.revision.completed",
            { userId: payload.userId, adaptationId: adaptation._id, skillSlug: adaptation.skillSlug },
            event.correlationId || null
          );
        }
      } catch (err) {
        console.error("[Kafka] Processing failed, sending to DLT:", err.message);
        await publishEvent(TOPICS.ROADMAP_REVISION_REQUESTED_DLT, payload.userId, "dlq.processing_error", {
          event,
          error: err.message,
        });
      }
    },
  });
}

async function stopConsumer() {
  await consumer.disconnect();
}

module.exports = { startConsumer, stopConsumer };