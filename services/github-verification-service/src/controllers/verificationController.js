import VerificationSession from "../models/VerificationSession.js";
import { fetchPublicRepoForVerification } from "../services/githubService.js";
import { verifyRepoAndGenerateQuestions, evaluateAnswers } from "../services/aiService.js";
import { parseGithubUrl } from "../utils/parseGithubUrl.js";
import { publishEvent } from "../kafka/producer.js";
import TOPICS from "../kafka/topics.js";
/**
 * Starts a verification session: fetches the public repo, verifies task completion,
 * generates 3 questions via LLM, stores the session, and returns sanitized questions.
 */
export async function startVerification(req, res) {
  try {
    const { userId, repoUrl,topicOrMilestone } = req.body || {};

    if (!userId || typeof userId !== "string" || !userId.trim()) {
      return res.status(400).json({
        success: false,
        message: "userId is required"
      });
    }

    if (!repoUrl || typeof repoUrl !== "string") {
      return res.status(400).json({
        success: false,
        message: "repoUrl is required"
      });
    }
  const { owner, repo } = parseGithubUrl(repoUrl);
    const {
      repositoryFullName,
      branch: resolvedBranch,
      commitSha,
      files
    } = await fetchPublicRepoForVerification({
      owner,
      repo,
      token: process.env.GITHUB_TOKEN
    });

    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No readable code files found in repository"
      });
    }

    const { verification, questions } = await verifyRepoAndGenerateQuestions({
      files,
      topicOrMilestone: topicOrMilestone,
      repositoryFullName
    });

    const passedCodeCheck = Boolean(verification?.passedCodeCheck);
    const status = passedCodeCheck ? "PENDING_QUIZ" : "CODE_REJECTED";

    const session = await VerificationSession.create({
      userId: userId.trim(),
      repositoryFullName,
      branch: resolvedBranch || "main",
      commitSha,
      topicOrMilestone: topicOrMilestone || "",
      source: "manual",
      verification,
      questions: passedCodeCheck ? questions : [],
      status
    });

    // Strip expectedAnswer and rubric before sending questions to the caller
    const safeQuestions = session.questions.map((q) => ({
      id: q.id,
      question: q.question,
      type: q.type,
      options: q.options,
      referencedFile: q.referencedFile
    }));

    return res.status(201).json({
      success: true,
      sessionId: session._id,
      status: session.status,
      verification: session.verification,
      questions: safeQuestions
    });
  } catch (err) {
    console.error("startVerification error:", err);
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || "Failed to start verification"
    });
  }
}

/**
 * Evaluates user-submitted answers for a PENDING_QUIZ session via LLM
 * and updates the session status to PASSED or FAILED.
 */
export async function submitAnswers(req, res) {
  try {
    const { sessionId } = req.params;
    const { userId, userAnswers } = req.body || {};

    if (!userId || typeof userId !== "string" || !userId.trim()) {
      return res.status(400).json({
        success: false,
        message: "userId is required"
      });
    }

    const session = await VerificationSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Verification session not found"
      });
    }

    if (session.userId !== userId.trim()) {
      return res.status(403).json({
        success: false,
        message: "Session does not belong to this user"
      });
    }

    if (session.status !== "PENDING_QUIZ") {
      return res.status(400).json({
        success: false,
        message: `Session is not awaiting answers (current status: ${session.status})`
      });
    }

    if (!Array.isArray(userAnswers) || userAnswers.length !== session.questions.length) {
      return res.status(400).json({
        success: false,
        message: `userAnswers must be an array of ${session.questions.length} answers`
      });
    }

    const evaluation = await evaluateAnswers({
      questions: session.questions,
      userAnswers
    });

    session.userAnswers = userAnswers.map((ans) => String(ans ?? ""));
    session.evaluation = evaluation;
    session.status = evaluation.passed ? "PASSED" : "FAILED";
    await session.save();
    try {
      await publishEvent(
        TOPICS.GITHUB_VERIFICATION_COMPLETED,
        session.userId,
        TOPICS.GITHUB_VERIFICATION_COMPLETED,
        {
          sessionId: session._id.toString(),
          userId: session.userId,
          repositoryFullName: session.repositoryFullName,
          branch: session.branch,
          commitSha: session.commitSha,
          topicOrMilestone: session.topicOrMilestone,
          status: session.status, // "PASSED" or "FAILED"
          evaluation: session.evaluation,
        },
        session._id.toString() // correlationId
      );
      console.log(`[Kafka] Published ${TOPICS.GITHUB_VERIFICATION_COMPLETED} for session=${session._id}`);
    } catch (kafkaErr) {
      // MongoDB already saved the grade; don't fail the learner's HTTP response if Kafka briefly blips
      console.error("[Kafka] Failed to publish verification event:", kafkaErr.message);
    }
    return res.status(200).json({
      success: true,
      sessionId: session._id,
      status: session.status,
      evaluation: session.evaluation
    });
  } catch (err) {
    console.error("submitAnswers error:", err);
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || "Failed to evaluate answers"
    });
  }
}
