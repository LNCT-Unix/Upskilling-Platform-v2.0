import mongoose from "mongoose";
import VerificationSession from "../models/VerificationSession.js";
import { fetchPublicRepoForVerification } from "./githubService.js";
import { verifyRepoAndGenerateQuestions, evaluateAnswers } from "./aiService.js";
import { parseGithubUrl } from "../utils/parseGithubUrl.js";

export const DEFAULT_MAX_ATTEMPTS = 3;

function createHttpError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || !value.trim()) {
    throw createHttpError(`${fieldName} is required`, 400);
  }
  return value.trim();
}

export function getAttemptSummary(session) {
  const maxAttempts = Number(session?.maxAttempts) || DEFAULT_MAX_ATTEMPTS;
  const attemptsUsed = Number(session?.attemptsUsed) || 0;
  const attemptsRemaining =
    session?.status === "CODE_REJECTED" ? 0 : Math.max(0, maxAttempts - attemptsUsed);

  return { attemptsUsed, maxAttempts, attemptsRemaining };
}

export function sanitizeQuestions(questions = []) {
  return questions.map(({ id, question, type, options, referencedFile }) => ({
    id,
    question,
    type,
    options: options || [],
    referencedFile: referencedFile || "",
  }));
}

export function buildSessionEvent(session, extra = {}) {
  return {
    requestId: session?.requestId ? String(session.requestId) : null,
    sessionId: session?._id ? session._id.toString() : null,
    userId: session?.userId ? String(session.userId) : null,
    skillId: session?.skillId ? String(session.skillId) : null,
    skillSlug: session?.skillSlug ? String(session.skillSlug) : null,
    repositoryFullName: session?.repositoryFullName ?? null,
    branch: session?.branch ?? null,
    commitSha: session?.commitSha ?? null,
    targetPath: session?.targetPath || "",
    topicOrMilestone: session?.topicOrMilestone || "",
    status: session?.status,
    ...getAttemptSummary(session),
    errorMessage: null,
    ...extra,
  };
}

async function findExistingByRequest(userId, requestId) {
  if (!requestId) return null;
  const existing = await VerificationSession.findOne({ userId, requestId });
  return existing
    ? { session: existing, created: false, safeQuestions: sanitizeQuestions(existing.questions) }
    : null;
}

export async function createOrGetVerificationSession({
  userId,
  repoUrl,
  branch = null,
  targetPath = "",
  folderPath = "",
  filePath = "",
  topicOrMilestone = "",
  taskDescription = "",
  requestId = null,
  source = "manual",
  skillId = null,
  skillSlug = null,
}) {
  const normalizedUserId = requireNonEmpty(userId, "userId");
  const normalizedRepoUrl = requireNonEmpty(repoUrl, "repoUrl");
  const normalizedRequestId = requestId ? String(requestId).trim() : null;

  const existing = await findExistingByRequest(normalizedUserId, normalizedRequestId);
  if (existing) return existing;

  let parsedUrl;
  try {
    parsedUrl = parseGithubUrl(normalizedRepoUrl);
  } catch (err) {
    throw createHttpError(err.message || "Invalid GitHub repository URL", 400);
  }

  const requestedBranch = (branch && String(branch).trim()) || parsedUrl.branch || null;
  const requestedPath = targetPath || folderPath || filePath || parsedUrl.targetPath || "";

  const {
    repositoryFullName,
    branch: resolvedBranch,
    commitSha,
    targetPath: resolvedTargetPath,
    files,
  } = await fetchPublicRepoForVerification({
    owner: parsedUrl.owner,
    repo: parsedUrl.repo,
    branch: requestedBranch,
    targetPath: requestedPath,
    token: process.env.GITHUB_TOKEN,
  });

  if (!Array.isArray(files) || files.length === 0) {
    throw createHttpError(
      resolvedTargetPath
        ? `No readable code files found at path: "${resolvedTargetPath}"`
        : "No readable code files found in repository",
      400
    );
  }

  const { verification, questions } = await verifyRepoAndGenerateQuestions({
    files,
    topicOrMilestone,
    taskDescription,
    repositoryFullName,
  });

  const passedCodeCheck = Boolean(verification?.passedCodeCheck);

  try {
    const session = await VerificationSession.create({
      userId: normalizedUserId,
      requestId: normalizedRequestId,
      skillId: skillId ? String(skillId).trim() : null,
      skillSlug: skillSlug ? String(skillSlug).trim() : null,
      repositoryFullName,
      branch: resolvedBranch || "main",
      commitSha,
      targetPath: resolvedTargetPath || "",
      topicOrMilestone: topicOrMilestone ? String(topicOrMilestone).trim() : "",
      source,
      verification,
      questions: passedCodeCheck ? questions : [],
      status: passedCodeCheck ? "PENDING_QUIZ" : "CODE_REJECTED",
    });

    return { session, created: true, safeQuestions: sanitizeQuestions(session.questions) };
  } catch (err) {
    if (err?.code === 11000) {
      const raced = await findExistingByRequest(normalizedUserId, normalizedRequestId);
      if (raced) return raced;
    }
    throw err;
  }
}

export async function getSessionForUser({ userId, sessionId, requestId }) {
  const normalizedUserId = requireNonEmpty(userId, "userId");

  if (requestId) {
    const session = await VerificationSession.findOne({
      userId: normalizedUserId,
      requestId: String(requestId).trim(),
    });
    if (!session) throw createHttpError("Verification session not found", 404);
    return session;
  }

  if (!mongoose.isValidObjectId(sessionId)) {
    throw createHttpError("Invalid sessionId", 400);
  }

  const session = await VerificationSession.findById(sessionId);
  if (!session) throw createHttpError("Verification session not found", 404);
  if (session.userId !== normalizedUserId) {
    throw createHttpError("Session does not belong to this user", 403);
  }
  return session;
}

export async function evaluateSessionAnswers(
  { sessionId, userId, userAnswers, submissionId = null },
  deps = { VerificationSessionModel: VerificationSession, evaluateAnswersFn: evaluateAnswers }
) {
  const normalizedUserId = requireNonEmpty(userId, "userId");
  if (!mongoose.isValidObjectId(sessionId)) {
    throw createHttpError("Invalid sessionId", 400);
  }

  const session = await deps.VerificationSessionModel.findById(sessionId);
  if (!session) throw createHttpError("Verification session not found", 404);
  if (session.userId !== normalizedUserId) {
    throw createHttpError("Session does not belong to this user", 403);
  }

  // Idempotency: return existing attempt if Kafka redelivers the same submissionId
  const normalizedSubmissionId = submissionId ? String(submissionId).trim() : null;
  if (normalizedSubmissionId) {
    const existingAttempt = (session.attempts || []).find(
      (a) => a.submissionId === normalizedSubmissionId
    );
    if (existingAttempt) {
      return {
        session,
        evaluation: existingAttempt.evaluation,
        passed: Boolean(existingAttempt.evaluation?.passed),
        isTerminal: session.status !== "PENDING_QUIZ",
        reused: true,
        ...getAttemptSummary(session),
      };
    }
  }

  if (session.status !== "PENDING_QUIZ") {
    throw createHttpError(
      `Session is not awaiting answers (current status: ${session.status})`,
      400
    );
  }
  if (!Array.isArray(userAnswers) || userAnswers.length !== session.questions.length) {
    throw createHttpError(
      `userAnswers must be an array of ${session.questions.length} answers`,
      400
    );
  }

  const evaluation = await deps.evaluateAnswersFn({
    questions: session.questions,
    userAnswers,
  });

  const maxAttempts = Number(session.maxAttempts) || DEFAULT_MAX_ATTEMPTS;
  const nextAttemptNumber = (Number(session.attemptsUsed) || 0) + 1;
  const normalizedAnswers = userAnswers.map((ans) => String(ans ?? ""));
  const passed = Boolean(evaluation.passed);
  const nextStatus = passed ? "PASSED" : nextAttemptNumber >= maxAttempts ? "FAILED" : "PENDING_QUIZ";

  session.userAnswers = normalizedAnswers;
  session.evaluation = evaluation;
  session.attemptsUsed = nextAttemptNumber;
  session.maxAttempts = maxAttempts;
  session.attempts.push({
    attemptNumber: nextAttemptNumber,
    submissionId: normalizedSubmissionId,
    userAnswers: normalizedAnswers,
    evaluation,
    submittedAt: new Date(),
  });
  session.status = nextStatus;

  await session.save();

  return {
    session,
    evaluation,
    passed,
    isTerminal: nextStatus !== "PENDING_QUIZ",
    reused: false,
    ...getAttemptSummary(session),
  };
}
