const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const crypto = require("node:crypto");

const TOPICS = require("../src/kafka/topics");

function isKafkaReachable(host = "localhost", port = 9092, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

test("live Docker Kafka round-trip with Node.js consumer and producer", async (t) => {
  const reachable = await isKafkaReachable();
  if (!reachable) {
    t.skip("Kafka broker not reachable at localhost:9092");
    return;
  }

  // Isolate groupId so we don't conflict with any running instance
  process.env.KAFKA_GROUP_ID = `revision-roadmap-live-test-${crypto.randomUUID()}`;
  process.env.KAFKA_CLIENT_ID = "revision-roadmap-live-test";

  const revisionServicePath = require.resolve("../src/features/revision-adaptation/service");
  const revisionHandlerPath = require.resolve("../src/features/revision-adaptation/kafkaHandler");
  const consumerPath = require.resolve("../src/kafka/consumer");
  const producerPath = require.resolve("../src/kafka/producer");
  const clientPath = require.resolve("../src/kafka/client");

  delete require.cache[revisionHandlerPath];
  delete require.cache[consumerPath];
  delete require.cache[producerPath];
  delete require.cache[clientPath];

  require.cache[revisionServicePath] = {
    id: revisionServicePath,
    filename: revisionServicePath,
    loaded: true,
    exports: {
      createOrGetMilestoneAdaptation: async (data) => ({
        adaptation: { _id: "67b000000000000000000777", skillSlug: data.skillSlug },
        created: true,
      }),
    },
  };

  const kafka = require(clientPath);
  const { connectProducer, disconnectProducer } = require(producerPath);
  const { startConsumer, stopConsumer } = require(consumerPath);

  const requestId = `node-live-${crypto.randomUUID()}`;
  const userId = `user-${crypto.randomUUID()}`;

  const testProducer = kafka.producer();
  const completionConsumer = kafka.consumer({
    groupId: `completion-verifier-${crypto.randomUUID()}`,
  });

  let completionResolve;
  const completionPromise = new Promise((resolve, reject) => {
    completionResolve = resolve;
    setTimeout(() => reject(new Error("Timed out waiting for roadmap.revision.completed event")), 15000);
  });

  try {
    await connectProducer();
    await testProducer.connect();

    await completionConsumer.connect();
    await completionConsumer.subscribe({ topic: TOPICS.ROADMAP_REVISION_COMPLETED, fromBeginning: false });
    await completionConsumer.run({
      eachMessage: async ({ message }) => {
        const parsed = JSON.parse(message.value.toString());
        if (parsed.requestId === requestId) {
          completionResolve(parsed);
        }
      },
    });

    await startConsumer();

    // Give KafkaJS consumers a moment to finish initial partition assignment
    await new Promise((r) => setTimeout(r, 2000));

    await testProducer.send({
      topic: TOPICS.ROADMAP_REVISION_REQUESTED,
      messages: [
        {
          key: userId,
          value: JSON.stringify({
            userId,
            skillId: "skill-1",
            skillSlug: "spring-boot-rest",
            skillName: "Spring Boot REST",
            attemptId: "attempt-1",
            requestId,
            score: 2,
            totalQuestions: 8,
            wrongQuestions: [],
            existingTopics: [],
            existingResourceUrls: [],
          }),
        },
      ],
    });

    const completedEvent = await completionPromise;
    assert.deepEqual(completedEvent, {
      requestId,
      userId,
      attemptId: "attempt-1",
      skillId: "skill-1",
      skillSlug: "spring-boot-rest",
      adaptationId: "67b000000000000000000777",
      status: "COMPLETED",
      errorMessage: null,
    });
  } finally {
    await stopConsumer();
    await completionConsumer.disconnect();
    await testProducer.disconnect();
    await disconnectProducer();
  }
});
