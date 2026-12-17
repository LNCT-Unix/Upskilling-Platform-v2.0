import test from "node:test";
import assert from "node:assert/strict";
import TOPICS from "../src/kafka/topics.js";
import { handleKafkaMessage } from "../src/kafka/consumer.js";

function createMocks(createOrGetVerificationSession, evaluateSessionAnswers = async () => {}) {
  const rawCalls = [];
  const eventCalls = [];

  const deps = {
    createOrGetVerificationSession,
    evaluateSessionAnswers,
    publishRaw: async (topic, key, data) => {
      rawCalls.push({ topic, key, data });
    },
    publishEvent: async (topic, key, eventType, payload, correlationId) => {
      eventCalls.push({ topic, key, eventType, payload, correlationId });
    },
  };

  return { deps, rawCalls, eventCalls };
}

test("publishes flat PENDING_QUIZ event with sanitized questions on valid request", async () => {
  let receivedInput = null;
  const { deps, rawCalls, eventCalls } = createMocks(async (data) => {
    receivedInput = data;
    return {
      created: true,
      session: {
        _id: "67b000000000000000000010",
        requestId: data.requestId,
        userId: data.userId,
        skillId: data.skillId,
        skillSlug: data.skillSlug,
        repositoryFullName: "developit/mitt",
        branch: "main",
        commitSha: "abc123",
        topicOrMilestone: data.topicOrMilestone,
        status: "PENDING_QUIZ",
        verification: {
          passedCodeCheck: true,
          confidence: 0.9,
          summary: "Valid code",
          detectedConcepts: ["TS"],
        },
      },
      safeQuestions: [
        {
          id: "q1",
          question: "What does emit do?",
          type: "short_answer",
          options: [],
          referencedFile: "src/index.ts",
        },
      ],
    };
  });

  await handleKafkaMessage(
    {
      partition: 0,
      message: {
        value: Buffer.from(
          JSON.stringify({
            requestId: "req-1",
            userId: "user-123",
            repoUrl: "https://github.com/developit/mitt",
            topicOrMilestone: "TypeScript event emitter",
            skillId: "skill-1",
            skillSlug: "typescript",
          })
        ),
      },
    },
    deps
  );

  assert.equal(receivedInput.source, "kafka");
  assert.equal(eventCalls.length, 0);
  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].topic, TOPICS.GITHUB_VERIFICATION_QUESTIONS_GENERATED);
  assert.equal(rawCalls[0].key, "user-123");
  assert.equal(rawCalls[0].data.status, "PENDING_QUIZ");
  assert.equal(rawCalls[0].data.sessionId, "67b000000000000000000010");
  assert.equal(rawCalls[0].data.questions[0].expectedAnswer, undefined);
  assert.equal(rawCalls[0].data.questions[0].rubric, undefined);
});

test("publishes flat event even when existing session is reused (created=false)", async () => {
  const { deps, rawCalls, eventCalls } = createMocks(async (data) => ({
    created: false,
    session: {
      _id: "67b000000000000000000011",
      requestId: data.requestId,
      userId: data.userId,
      skillId: null,
      skillSlug: null,
      repositoryFullName: "developit/mitt",
      branch: "main",
      commitSha: "def456",
      topicOrMilestone: "",
      status: "CODE_REJECTED",
      verification: {
        passedCodeCheck: false,
        confidence: 0.2,
        summary: "Boilerplate only",
        detectedConcepts: [],
      },
    },
    safeQuestions: [],
  }));

  await handleKafkaMessage(
    {
      partition: 1,
      message: {
        value: Buffer.from(
          JSON.stringify({
            payload: {
              requestId: "req-reused",
              userId: "user-1",
              repoUrl: "https://github.com/developit/mitt",
            },
          })
        ),
      },
    },
    deps
  );

  assert.equal(eventCalls.length, 0);
  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].data.status, "CODE_REJECTED");
  assert.equal(rawCalls[0].data.requestId, "req-reused");
  assert.equal(rawCalls[0].data.sessionId, "67b000000000000000000011");
  assert.deepEqual(rawCalls[0].data.questions, []);
});

test("routes missing required fields to DLT and emits FAILED event", async () => {
  const { deps, rawCalls, eventCalls } = createMocks(async () => {
    throw new Error("should not be called");
  });

  await handleKafkaMessage(
    {
      partition: 0,
      message: {
        value: Buffer.from(JSON.stringify({ requestId: "req-bad", userId: "user-1" })),
      },
    },
    deps
  );

  assert.equal(eventCalls.length, 1);
  assert.equal(eventCalls[0].topic, TOPICS.GITHUB_VERIFICATION_REQUESTED_DLT);
  assert.equal(eventCalls[0].eventType, "dlq.validation_error");

  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].topic, TOPICS.GITHUB_VERIFICATION_QUESTIONS_GENERATED);
  assert.equal(rawCalls[0].data.status, "FAILED");
  assert.equal(rawCalls[0].data.requestId, "req-bad");
});

test("routes invalid JSON to DLT without throwing", async () => {
  const { deps, rawCalls, eventCalls } = createMocks(async () => {
    throw new Error("should not be called");
  });

  await handleKafkaMessage(
    {
      partition: 0,
      message: { value: Buffer.from("{bad-json") },
    },
    deps
  );

  assert.equal(rawCalls.length, 0);
  assert.equal(eventCalls.length, 1);
  assert.equal(eventCalls[0].topic, TOPICS.GITHUB_VERIFICATION_REQUESTED_DLT);
  assert.equal(eventCalls[0].eventType, "dlq.parse_error");
});

test("sends to DLT and emits FAILED event when processing throws", async () => {
  const { deps, rawCalls, eventCalls } = createMocks(async () => {
    throw new Error("GitHub rate limit exceeded");
  });

  await handleKafkaMessage(
    {
      partition: 0,
      message: {
        value: Buffer.from(
          JSON.stringify({
            requestId: "req-err",
            userId: "user-err",
            repoUrl: "https://github.com/developit/mitt",
          })
        ),
      },
    },
    deps
  );

  assert.equal(eventCalls.length, 1);
  assert.equal(eventCalls[0].topic, TOPICS.GITHUB_VERIFICATION_REQUESTED_DLT);
  assert.equal(eventCalls[0].eventType, "dlq.processing_error");

  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].topic, TOPICS.GITHUB_VERIFICATION_QUESTIONS_GENERATED);
  assert.equal(rawCalls[0].data.status, "FAILED");
  assert.equal(rawCalls[0].data.errorMessage, "GitHub rate limit exceeded");
});

test("evaluates submission message and publishes flat result to github.verification.completed", async () => {
  let receivedInput = null;
  const { deps, rawCalls, eventCalls } = createMocks(
    async () => {
      throw new Error("should not be called");
    },
    async (input) => {
      receivedInput = input;
      return {
        reused: false,
        passed: false,
        evaluation: { passed: false, score: 63, feedback: ["Partial", "Correct", "Partial"] },
        session: {
          _id: input.sessionId,
          requestId: "req-1",
          userId: input.userId,
          skillId: "skill-1",
          skillSlug: "typescript",
          repositoryFullName: "developit/mitt",
          branch: "main",
          commitSha: "abc123",
          targetPath: "src",
          topicOrMilestone: "TypeScript event emitter",
          status: "PENDING_QUIZ",
          attemptsUsed: 1,
          maxAttempts: 3,
        },
      };
    }
  );

  await handleKafkaMessage(
    {
      topic: TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED,
      partition: 0,
      message: {
        value: Buffer.from(
          JSON.stringify({
            submissionId: "sub-1",
            sessionId: "67b000000000000000000010",
            userId: "user-123",
            userAnswers: ["a1", "a2", "a3"],
          })
        ),
      },
    },
    deps
  );

  assert.equal(receivedInput.submissionId, "sub-1");
  assert.deepEqual(receivedInput.userAnswers, ["a1", "a2", "a3"]);
  assert.equal(eventCalls.length, 0);
  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].topic, TOPICS.GITHUB_VERIFICATION_COMPLETED);
  assert.equal(rawCalls[0].key, "user-123");
  assert.equal(rawCalls[0].data.submissionId, "sub-1");
  assert.equal(rawCalls[0].data.status, "PENDING_QUIZ");
  assert.equal(rawCalls[0].data.passed, false);
  assert.equal(rawCalls[0].data.attemptsRemaining, 2);
});

test("routes invalid submission payload to submission DLT and emits FAILED", async () => {
  const { deps, rawCalls, eventCalls } = createMocks(async () => {});

  await handleKafkaMessage(
    {
      topic: TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED,
      partition: 0,
      message: {
        value: Buffer.from(JSON.stringify({ submissionId: "sub-bad", userId: "user-1" })),
      },
    },
    deps
  );

  assert.equal(eventCalls.length, 1);
  assert.equal(eventCalls[0].topic, TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED_DLT);
  assert.equal(eventCalls[0].eventType, "dlq.validation_error");

  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].topic, TOPICS.GITHUB_VERIFICATION_COMPLETED);
  assert.equal(rawCalls[0].data.status, "FAILED");
  assert.equal(rawCalls[0].data.requestId, "sub-bad");
});

test("routes invalid JSON on submission topic to submission DLT", async () => {
  const { deps, rawCalls, eventCalls } = createMocks(async () => {});

  await handleKafkaMessage(
    {
      topic: TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED,
      partition: 0,
      message: { value: Buffer.from("{bad-json") },
    },
    deps
  );

  assert.equal(rawCalls.length, 0);
  assert.equal(eventCalls.length, 1);
  assert.equal(eventCalls[0].topic, TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED_DLT);
  assert.equal(eventCalls[0].eventType, "dlq.parse_error");
});

test("routes submission processing error to submission DLT and emits FAILED", async () => {
  const { deps, rawCalls, eventCalls } = createMocks(
    async () => {},
    async () => {
      throw new Error("Session is not awaiting answers");
    }
  );

  await handleKafkaMessage(
    {
      topic: TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED,
      partition: 0,
      message: {
        value: Buffer.from(
          JSON.stringify({
            submissionId: "sub-err",
            sessionId: "67b000000000000000000010",
            userId: "user-err",
            userAnswers: ["a1", "a2", "a3"],
          })
        ),
      },
    },
    deps
  );

  assert.equal(eventCalls.length, 1);
  assert.equal(eventCalls[0].topic, TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED_DLT);
  assert.equal(eventCalls[0].eventType, "dlq.processing_error");

  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].topic, TOPICS.GITHUB_VERIFICATION_COMPLETED);
  assert.equal(rawCalls[0].data.status, "FAILED");
  assert.equal(rawCalls[0].data.errorMessage, "Session is not awaiting answers");
});
