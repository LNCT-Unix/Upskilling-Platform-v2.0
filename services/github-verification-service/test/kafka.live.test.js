import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import crypto from "node:crypto";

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

  process.env.KAFKA_GROUP_ID = `github-verification-live-test-${crypto.randomUUID()}`;
  process.env.KAFKA_CLIENT_ID = "github-verification-live-test";
  process.env.KAFKAJS_NO_PARTITIONER_WARNING = "1";

  const { default: kafka, ensureTopicsExist } = await import("../src/kafka/client.js");
  const { default: TOPICS } = await import("../src/kafka/topics.js");
  const { connectProducer, disconnectProducer, publishEvent, publishRaw } = await import(
    "../src/kafka/producer.js"
  );
  const { startConsumer, stopConsumer } = await import("../src/kafka/consumer.js");

  const requestId = `gh-live-${crypto.randomUUID()}`;
  const userId = `user-${crypto.randomUUID()}`;

  const testProducer = kafka.producer();
  const resultConsumer = kafka.consumer({
    groupId: `gh-verifier-${crypto.randomUUID()}`,
  });

  let resolveResult;
  let timeoutId;
  const resultPromise = new Promise((resolve, reject) => {
    resolveResult = resolve;
    timeoutId = setTimeout(
      () => reject(new Error("Timed out waiting for github.verification.questions.generated")),
      15000
    );
  });

  try {
    await ensureTopicsExist(Object.values(TOPICS));
    await connectProducer();
    await testProducer.connect();

    await resultConsumer.connect();
    await resultConsumer.subscribe({
      topic: TOPICS.GITHUB_VERIFICATION_QUESTIONS_GENERATED,
      fromBeginning: false,
    });
    await resultConsumer.run({
      eachMessage: async ({ message }) => {
        const parsed = JSON.parse(message.value.toString());
        if (parsed.requestId === requestId) {
          resolveResult(parsed);
        }
      },
    });

    await startConsumer({
      publishEvent,
      publishRaw,
      createOrGetVerificationSession: async (data) => ({
        created: true,
        session: {
          _id: "67b000000000000000000888",
          requestId: data.requestId,
          userId: data.userId,
          skillId: data.skillId,
          skillSlug: data.skillSlug,
          repositoryFullName: "developit/mitt",
          branch: "main",
          commitSha: "deadbeef",
          topicOrMilestone: data.topicOrMilestone,
          status: "PENDING_QUIZ",
          verification: {
            passedCodeCheck: true,
            confidence: 0.95,
            summary: "Mocked pass",
            detectedConcepts: ["TS"],
          },
        },
        safeQuestions: [
          {
            id: "q1",
            question: "Q1?",
            type: "short_answer",
            options: [],
            referencedFile: "src/index.ts",
          },
        ],
      }),
    });

    await new Promise((r) => setTimeout(r, 2000));

    await testProducer.send({
      topic: TOPICS.GITHUB_VERIFICATION_REQUESTED,
      messages: [
        {
          key: userId,
          value: JSON.stringify({
            requestId,
            userId,
            repoUrl: "https://github.com/developit/mitt",
            topicOrMilestone: "TypeScript event emitter",
            skillId: "skill-1",
            skillSlug: "typescript",
          }),
        },
      ],
    });

    const event = await resultPromise;
    assert.equal(event.requestId, requestId);
    assert.equal(event.userId, userId);
    assert.equal(event.sessionId, "67b000000000000000000888");
    assert.equal(event.status, "PENDING_QUIZ");
    assert.equal(event.questions.length, 1);
  } finally {
    clearTimeout(timeoutId);
    await stopConsumer();
    await resultConsumer.disconnect();
    await testProducer.disconnect();
    await disconnectProducer();
  }
});
