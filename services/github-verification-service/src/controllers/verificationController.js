import {
  buildSessionEvent,
  createOrGetVerificationSession,
  evaluateSessionAnswers,
  getAttemptSummary,
  getSessionForUser,
  sanitizeQuestions,
} from "../services/verificationService.js";
import { publishRaw } from "../kafka/producer.js";
import TOPICS from "../kafka/topics.js";

export function buildVerificationCompletedEvent(session) {
  return buildSessionEvent(session, { evaluation: session.evaluation });
}

function formatSessionResponse(session, extra = {}) {
  return {
    success: true,
    sessionId: session._id,
    requestId: session.requestId ?? null,
    targetPath: session.targetPath || "",
    status: session.status,
    ...getAttemptSummary(session),
    verification: session.verification,
    questions: sanitizeQuestions(session.questions),
    ...extra,
  };
}

function handleControllerError(res, label, err, fallbackMessage) {
  console.error(`${label} error:`, err);
  return res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || fallbackMessage,
  });
}

export async function startVerification(req, res) {
  try {
    const {
      userId,
      repoUrl,
      branch,
      targetPath,
      folderPath,
      filePath,
      topicOrMilestone,
      requestId,
      skillId,
      skillSlug,
    } = req.body || {};
    const { session, created } = await createOrGetVerificationSession({
      userId,
      repoUrl,
      branch,
      targetPath,
      folderPath,
      filePath,
      topicOrMilestone,
      requestId,
      source: "manual",
      skillId,
      skillSlug,
    });

    return res.status(created ? 201 : 200).json(formatSessionResponse(session));
  } catch (err) {
    return handleControllerError(res, "startVerification", err, "Failed to start verification");
  }
}

export async function getVerificationByRequest(req, res) {
  try {
    const session = await getSessionForUser({
      userId: req.query.userId || req.headers["x-user-id"],
      requestId: req.params.requestId,
    });
    return res.status(200).json(formatSessionResponse(session, { evaluation: session.evaluation }));
  } catch (err) {
    return handleControllerError(res, "getVerificationByRequest", err, "Failed to fetch verification session");
  }
}

export async function getVerificationById(req, res) {
  try {
    const session = await getSessionForUser({
      userId: req.query.userId || req.headers["x-user-id"],
      sessionId: req.params.sessionId,
    });
    return res.status(200).json(formatSessionResponse(session, { evaluation: session.evaluation }));
  } catch (err) {
    return handleControllerError(res, "getVerificationById", err, "Failed to fetch verification session");
  }
}

export async function submitAnswers(req, res) {
  try {
    const { sessionId } = req.params;
    const { userId, userAnswers } = req.body || {};

    const {
      session,
      evaluation,
      passed,
      isTerminal,
      attemptsUsed,
      maxAttempts,
      attemptsRemaining,
    } = await evaluateSessionAnswers({ sessionId, userId, userAnswers });

    if (isTerminal) {
      try {
        await publishRaw(
          TOPICS.GITHUB_VERIFICATION_COMPLETED,
          session.userId,
          buildVerificationCompletedEvent(session)
        );
        console.log(
          `[Kafka] Published ${TOPICS.GITHUB_VERIFICATION_COMPLETED} for session=${session._id} status=${session.status}`
        );
      } catch (kafkaErr) {
        console.error("[Kafka] Failed to publish verification event:", kafkaErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      sessionId: session._id,
      status: session.status,
      passed,
      attemptsUsed,
      maxAttempts,
      attemptsRemaining,
      evaluation,
    });
  } catch (err) {
    return handleControllerError(res, "submitAnswers", err, "Failed to evaluate answers");
  }
}
