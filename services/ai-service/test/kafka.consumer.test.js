const test = require("node:test");
const assert = require("node:assert/strict");

const TOPICS = require("../src/kafka/topics");

function loadConsumerWithMocks({
  createOrGetMilestoneAdaptation = async () => {
    throw new Error("should not be called");
  },
  generateSkills = async () => {
    throw new Error("should not be called");
  },
  generateAssessments = async () => {
    throw new Error("should not be called");
  },
}) {
  const producerPath = require.resolve("../src/kafka/producer");
  const revisionServicePath = require.resolve("../src/features/revision-adaptation/service");
  const mentorServicePath = require.resolve("../src/features/mentor-content/service");
  const revisionHandlerPath = require.resolve("../src/features/revision-adaptation/kafkaHandler");
  const mentorHandlerPath = require.resolve("../src/features/mentor-content/kafkaHandler");
  const consumerPath = require.resolve("../src/kafka/consumer");

  delete require.cache[revisionHandlerPath];
  delete require.cache[mentorHandlerPath];
  delete require.cache[consumerPath];

  const rawCalls = [];
  const eventCalls = [];

  require.cache[producerPath] = {
    id: producerPath,
    filename: producerPath,
    loaded: true,
    exports: {
      connectProducer: async () => {},
      disconnectProducer: async () => {},
      publishRaw: async (topic, key, data) => {
        rawCalls.push({ topic, key, data });
      },
      publishEvent: async (topic, key, eventType, payload, correlationId) => {
        eventCalls.push({ topic, key, eventType, payload, correlationId });
      },
    },
  };

  require.cache[revisionServicePath] = {
    id: revisionServicePath,
    filename: revisionServicePath,
    loaded: true,
    exports: { createOrGetMilestoneAdaptation },
  };

  require.cache[mentorServicePath] = {
    id: mentorServicePath,
    filename: mentorServicePath,
    loaded: true,
    exports: {
      generateSkills,
      generateAssessments,
    },
  };

  const { handleRevisionAdaptationMessage: handleKafkaMessage, handleMentorAiMessage } = require(consumerPath);
  return { handleKafkaMessage, handleMentorAiMessage, rawCalls, eventCalls };
}

test("publishes flat COMPLETED event matching gateway contract when adaptation is created", async () => {
  let receivedInput = null;
  const { handleKafkaMessage, rawCalls, eventCalls } = loadConsumerWithMocks({
    createOrGetMilestoneAdaptation: async (data) => {
      receivedInput = data;
      return {
        adaptation: { _id: "67b000000000000000000010", skillSlug: "spring-boot-rest" },
        created: true,
      };
    },
  });

  const gatewayPayload = {
    userId: "user-123",
    skillId: "skill-456",
    skillSlug: "spring-boot-rest",
    skillName: "Spring Boot REST",
    attemptId: "attempt-789",
    requestId: "req-abc",
    score: 3,
    totalQuestions: 8,
    wrongQuestions: [],
    existingTopics: [],
    existingResourceUrls: [],
  };

  await handleKafkaMessage({
    partition: 0,
    message: { value: Buffer.from(JSON.stringify(gatewayPayload)) },
  });

  assert.equal(receivedInput.requestId, "req-abc");
  assert.equal(eventCalls.length, 0);
  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].topic, TOPICS.ROADMAP_REVISION_COMPLETED);
  assert.equal(rawCalls[0].key, "user-123");
  assert.deepEqual(rawCalls[0].data, {
    requestId: "req-abc",
    userId: "user-123",
    attemptId: "attempt-789",
    skillId: "skill-456",
    skillSlug: "spring-boot-rest",
    adaptationId: "67b000000000000000000010",
    status: "COMPLETED",
    errorMessage: null,
  });
});

test("publishes COMPLETED event even when existing adaptation is reused (created=false)", async () => {
  const { handleKafkaMessage, rawCalls } = loadConsumerWithMocks({
    createOrGetMilestoneAdaptation: async () => ({
      adaptation: { _id: "67b000000000000000000011", skillSlug: "java-collections" },
      created: false,
    }),
  });

  await handleKafkaMessage({
    partition: 1,
    message: {
      value: Buffer.from(
        JSON.stringify({
          userId: "user-1",
          skillSlug: "java-collections",
          attemptId: "attempt-1",
          requestId: "req-reused",
        })
      ),
    },
  });

  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].data.status, "COMPLETED");
  assert.equal(rawCalls[0].data.requestId, "req-reused");
  assert.equal(rawCalls[0].data.adaptationId, "67b000000000000000000011");
});

test("sends to DLT and publishes FAILED event when processing throws", async () => {
  const { handleKafkaMessage, rawCalls, eventCalls } = loadConsumerWithMocks({
    createOrGetMilestoneAdaptation: async () => {
      throw new Error("Groq API key invalid");
    },
  });

  await handleKafkaMessage({
    partition: 0,
    message: {
      value: Buffer.from(
        JSON.stringify({
          userId: "user-err",
          skillId: "skill-err",
          skillSlug: "spring-security",
          attemptId: "attempt-err",
          requestId: "req-err",
        })
      ),
    },
  });

  assert.equal(eventCalls.length, 1);
  assert.equal(eventCalls[0].topic, TOPICS.ROADMAP_REVISION_REQUESTED_DLT);
  assert.equal(eventCalls[0].eventType, "dlq.processing_error");

  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].topic, TOPICS.ROADMAP_REVISION_COMPLETED);
  assert.deepEqual(rawCalls[0].data, {
    requestId: "req-err",
    userId: "user-err",
    attemptId: "attempt-err",
    skillId: "skill-err",
    skillSlug: "spring-security",
    adaptationId: null,
    status: "FAILED",
    errorMessage: "Groq API key invalid",
  });
});

test("routes invalid JSON to DLT without throwing", async () => {
  const { handleKafkaMessage, rawCalls, eventCalls } = loadConsumerWithMocks({
    createOrGetMilestoneAdaptation: async () => {
      throw new Error("should not be called");
    },
  });

  await handleKafkaMessage({
    partition: 0,
    message: { value: Buffer.from("{bad-json") },
  });

  assert.equal(rawCalls.length, 0);
  assert.equal(eventCalls.length, 1);
  assert.equal(eventCalls[0].topic, TOPICS.ROADMAP_REVISION_REQUESTED_DLT);
  assert.equal(eventCalls[0].eventType, "dlq.parse_error");
});

test("publishes COMPLETED event for mentor AI SKILLS job", async () => {
  const { handleMentorAiMessage, rawCalls, eventCalls } = loadConsumerWithMocks({
    generateSkills: async (input) => ({
      editable: true,
      autoPublished: false,
      skills: [{ name: "Docker", slug: "docker", difficultyLevel: input.targetLevel }],
    }),
  });

  await handleMentorAiMessage({
    partition: 0,
    message: {
      value: Buffer.from(
        JSON.stringify({
          jobId: "job-1",
          jobType: "SKILLS",
          mentorId: "mentor-1",
          trackName: "Cloud 101",
          targetLevel: "BEGINNER",
          skillCount: 1,
          existingSkills: [],
        })
      ),
    },
  });

  assert.equal(eventCalls.length, 0);
  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].topic, TOPICS.MENTOR_AI_COMPLETED);
  assert.equal(rawCalls[0].key, "job-1");
  assert.equal(rawCalls[0].data.status, "COMPLETED");
  assert.equal(rawCalls[0].data.jobType, "SKILLS");
  assert.equal(rawCalls[0].data.draftPayload.skills[0].slug, "docker");
});

test("publishes FAILED event and routes to DLT for invalid mentor AI payload", async () => {
  const { handleMentorAiMessage, rawCalls, eventCalls } = loadConsumerWithMocks({});

  await handleMentorAiMessage({
    partition: 0,
    message: {
      value: Buffer.from(JSON.stringify({ jobId: "job-2", jobType: "ASSESSMENTS", trackName: "Cloud 101" })),
    },
  });

  assert.equal(eventCalls.length, 1);
  assert.equal(eventCalls[0].topic, TOPICS.MENTOR_AI_REQUESTED_DLT);
  assert.equal(rawCalls.length, 1);
  assert.equal(rawCalls[0].topic, TOPICS.MENTOR_AI_COMPLETED);
  assert.equal(rawCalls[0].data.status, "FAILED");
  assert.equal(rawCalls[0].data.errorMessage, "skillName is required");
});
