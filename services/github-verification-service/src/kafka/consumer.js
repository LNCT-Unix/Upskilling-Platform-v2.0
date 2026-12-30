import crypto from "crypto";
import kafka, { ensureTopicsExist } from "./client.js";
import TOPICS from "./topics.js";
import { publishEvent, publishRaw } from "./producer.js";
import {
  buildSessionEvent,
  createOrGetVerificationSession,
  evaluateSessionAnswers,
} from "../services/verificationService.js";

const consumer = kafka.consumer({
  groupId: process.env.KAFKA_GROUP_ID || "github-verification-group",
  sessionTimeout: 90000,
  heartbeatInterval: 3000,
});

async function publishFailure(
  deps,
  { dltTopic, replyTopic, key, eventType, dltPayload, payload, requestId, errorMessage, skipReply = false }
) {
  await deps.publishEvent(dltTopic, key, eventType, dltPayload);

  if (!skipReply && (requestId || payload?.sessionId)) {
    await deps.publishRaw(
      replyTopic,
      key,
      buildSessionEvent(
        {
          _id: payload?.sessionId || null,
          requestId,
          userId: payload?.userId,
          skillId: payload?.skillId,
          skillSlug: payload?.skillSlug,
          topicOrMilestone: payload?.topicOrMilestone,
          status: "FAILED",
        },
        {
          eventId: crypto.randomUUID(),
          attemptsRemaining: 0,
          verification: null,
          questions: [],
          errorMessage,
        }
      )
    );
  }
}

async function handleSubmissionMessage({ partition, event, payload, deps }) {
  const submissionId =
    payload.submissionId || payload.requestId || event.correlationId || event.eventId || null;
  const sessionId = typeof payload.sessionId === "string" ? payload.sessionId.trim() : "";
  const userId = typeof payload.userId === "string" ? payload.userId.trim() : "";

  if (!sessionId || !userId || !Array.isArray(payload.userAnswers)) {
    console.error("[Kafka] Invalid submission payload, moving to DLT");
    await publishFailure(deps, {
      dltTopic: TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED_DLT,
      replyTopic: TOPICS.GITHUB_VERIFICATION_COMPLETED,
      key: userId || "unknown",
      eventType: "dlq.validation_error",
      dltPayload: { event },
      payload,
      requestId: submissionId,
      errorMessage: "Missing required fields: sessionId, userId, and userAnswers[]",
    });
    return;
  }

  try {
    const { session, evaluation, passed, reused } = await deps.evaluateSessionAnswers({
      sessionId,
      userId,
      userAnswers: payload.userAnswers,
      submissionId,
    });

    console.log(
      `[Kafka] ${reused ? "Reused" : "Evaluated"} submission session=${session._id} status=${session.status} (partition=${partition})`
    );

    await deps.publishRaw(
      TOPICS.GITHUB_VERIFICATION_COMPLETED,
      session.userId,
      buildSessionEvent(session, {
        eventId: crypto.randomUUID(),
        submissionId,
        passed,
        evaluation,
      })
    );
  } catch (err) {
    console.error("[Kafka] Submission evaluation failed, sending to DLT:", err.message);
    await publishFailure(deps, {
      dltTopic: TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED_DLT,
      replyTopic: TOPICS.GITHUB_VERIFICATION_COMPLETED,
      key: userId,
      eventType: "dlq.processing_error",
      dltPayload: { event, error: err.message },
      payload: { ...payload, userId, sessionId },
      requestId: submissionId,
      errorMessage: err.message,
      // Do not emit a FAILED reply for unauthorized cross-user submission attempts
      skipReply: err?.statusCode === 403,
    });
  }
}

export async function handleKafkaMessage(
  { topic = TOPICS.GITHUB_VERIFICATION_REQUESTED, partition, message },
  deps = {
    createOrGetVerificationSession,
    evaluateSessionAnswers,
    publishEvent,
    publishRaw,
  }
) {
  const rawValue = message.value?.toString();
  if (!rawValue) return;

  const isSubmission = topic === TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED;
  const dltTopic = isSubmission
    ? TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED_DLT
    : TOPICS.GITHUB_VERIFICATION_REQUESTED_DLT;

  let event;
  try {
    event = JSON.parse(rawValue);
  } catch (err) {
    console.error("[Kafka] Invalid JSON, moving to DLT:", err.message);
    await deps.publishEvent(dltTopic, "invalid-json", "dlq.parse_error", {
      rawValue,
      error: err.message,
    });
    return;
  }

  const payload = event.payload || event;
  if (isSubmission) {
    await handleSubmissionMessage({ partition, event, payload, deps });
    return;
  }

  const requestId = payload.requestId || event.correlationId || event.eventId || null;
  const userId = typeof payload.userId === "string" ? payload.userId.trim() : "";
  const repoUrl = typeof payload.repoUrl === "string" ? payload.repoUrl.trim() : "";

  if (!userId || !repoUrl) {
    console.error("[Kafka] Missing required fields (userId / repoUrl), moving to DLT");
    await publishFailure(deps, {
      dltTopic: TOPICS.GITHUB_VERIFICATION_REQUESTED_DLT,
      replyTopic: TOPICS.GITHUB_VERIFICATION_QUESTIONS_GENERATED,
      key: userId || "unknown",
      eventType: "dlq.validation_error",
      dltPayload: { event },
      payload,
      requestId,
      errorMessage: "Missing required fields: userId and repoUrl",
    });
    return;
  }

  try {
    const { session, created, safeQuestions } = await deps.createOrGetVerificationSession({
      userId,
      repoUrl,
      branch: payload.branch,
      targetPath: payload.targetPath,
      folderPath: payload.folderPath,
      filePath: payload.filePath,
      topicOrMilestone: payload.topicOrMilestone,
      taskDescription: payload.taskDescription,
      requestId,
      source: "kafka",
      skillId: payload.skillId,
      skillSlug: payload.skillSlug,
    });

    console.log(
      `[Kafka] ${created ? "Created" : "Reused"} verification session=${session._id} status=${session.status} (partition=${partition})`
    );

    await deps.publishRaw(
      TOPICS.GITHUB_VERIFICATION_QUESTIONS_GENERATED,
      session.userId,
      buildSessionEvent(session, {
        eventId: crypto.randomUUID(),
        requestId: session.requestId || requestId,
        verification: session.verification,
        questions: safeQuestions,
      })
    );
  } catch (err) {
    console.error("[Kafka] Processing failed, sending to DLT:", err.message);
    await publishFailure(deps, {
      dltTopic: TOPICS.GITHUB_VERIFICATION_REQUESTED_DLT,
      replyTopic: TOPICS.GITHUB_VERIFICATION_QUESTIONS_GENERATED,
      key: userId,
      eventType: "dlq.processing_error",
      dltPayload: { event, error: err.message },
      payload: { ...payload, userId },
      requestId,
      errorMessage: err.message,
    });
  }
}

export async function startConsumer(deps) {
  await ensureTopicsExist(Object.values(TOPICS));
  await consumer.connect();
  await consumer.subscribe({
    topics: [
      TOPICS.GITHUB_VERIFICATION_REQUESTED,
      TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED,
    ],
    fromBeginning: false,
  });
  console.log(
    `[Kafka] Subscribed to ${TOPICS.GITHUB_VERIFICATION_REQUESTED}, ${TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED}`
  );

  await consumer.run({
    eachMessage: async ({ topic, partition, message }) => {
      await handleKafkaMessage({ topic, partition, message }, deps);
    },
  });
}

export async function stopConsumer() {
  await consumer.disconnect();
}
