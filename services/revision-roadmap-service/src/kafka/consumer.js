const kafka = require("./client");
const TOPICS = require("./topics");
const { publishEvent, publishRaw } = require("./producer");
const { createOrGetMilestoneAdaptation } = require("../services/adaptationService");

const consumer = kafka.consumer({
  groupId: process.env.KAFKA_GROUP_ID || "revision-roadmap-group",
  sessionTimeout: 30000,
  heartbeatInterval: 3000,
});

function buildCompletedEvent({
  requestId,
  userId,
  attemptId = null,
  skillId = null,
  skillSlug = null,
  adaptationId = null,
  status,
  errorMessage = null,
}) {
  return {
    requestId: requestId || null,
    userId: userId ? String(userId) : null,
    attemptId: attemptId ? String(attemptId) : null,
    skillId: skillId ? String(skillId) : null,
    skillSlug: skillSlug ? String(skillSlug) : null,
    adaptationId: adaptationId ? String(adaptationId) : null,
    status,
    errorMessage,
  };
}

async function handleKafkaMessage({ partition, message }) {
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

  const payload = event.payload || event; // Supports wrapped or plain JSON
  const requestId = payload.requestId || event.correlationId || event.eventId || null;

  if (!payload.userId || (!payload.skillSlug && !payload.skillName && !payload.skillId)) {
    console.error("[Kafka] Missing required fields, moving to DLT");
    await publishEvent(TOPICS.ROADMAP_REVISION_REQUESTED_DLT, payload.userId || "unknown", "dlq.validation_error", {
      event,
    });
    if (requestId) {
      await publishRaw(
        TOPICS.ROADMAP_REVISION_COMPLETED,
        payload.userId || "unknown",
        buildCompletedEvent({
          requestId,
          userId: payload.userId,
          attemptId: payload.attemptId,
          skillId: payload.skillId,
          skillSlug: payload.skillSlug,
          status: "FAILED",
          errorMessage: "Missing required fields: userId and skill identifier",
        })
      );
    }
    return;
  }

  try {
    const { adaptation, created } = await createOrGetMilestoneAdaptation({
      ...payload,
      requestId,
    });

    console.log(
      `[Kafka] ${created ? "Created" : "Reused"} adaptation=${adaptation._id} (partition=${partition})`
    );

    await publishRaw(
      TOPICS.ROADMAP_REVISION_COMPLETED,
      payload.userId,
      buildCompletedEvent({
        requestId,
        userId: payload.userId,
        attemptId: payload.attemptId,
        skillId: payload.skillId,
        skillSlug: adaptation.skillSlug || payload.skillSlug,
        adaptationId: adaptation._id,
        status: "COMPLETED",
      })
    );
  } catch (err) {
    console.error("[Kafka] Processing failed, sending to DLT:", err.message);
    await publishEvent(TOPICS.ROADMAP_REVISION_REQUESTED_DLT, payload.userId, "dlq.processing_error", {
      event,
      error: err.message,
    });
    await publishRaw(
      TOPICS.ROADMAP_REVISION_COMPLETED,
      payload.userId,
      buildCompletedEvent({
        requestId,
        userId: payload.userId,
        attemptId: payload.attemptId,
        skillId: payload.skillId,
        skillSlug: payload.skillSlug,
        status: "FAILED",
        errorMessage: err.message,
      })
    );
  }
}

async function startConsumer() {
  await consumer.connect();
  await consumer.subscribe({ topic: TOPICS.ROADMAP_REVISION_REQUESTED, fromBeginning: false });
  console.log(`[Kafka] Subscribed to ${TOPICS.ROADMAP_REVISION_REQUESTED}`);

  await consumer.run({
    eachMessage: async ({ partition, message, heartbeat }) => {
      const heartbeatTimer = setInterval(() => {
        heartbeat().catch(() => {});
      }, 5000);
      try {
        await handleKafkaMessage({ partition, message });
      } finally {
        clearInterval(heartbeatTimer);
      }
    },
  });
}

async function stopConsumer() {
  await consumer.disconnect();
}

module.exports = { startConsumer, stopConsumer, handleKafkaMessage, buildCompletedEvent };
