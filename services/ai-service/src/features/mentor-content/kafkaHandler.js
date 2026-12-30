const TOPICS = require("../../kafka/topics");
const { publishEvent, publishRaw } = require("../../kafka/producer");
const { generateSkills, generateAssessments } = require("./service");
const { parseSkillsInput, parseAssessmentsInput } = require("./validator");

const JOB_HANDLERS = {
  SKILLS: { parse: parseSkillsInput, generate: generateSkills },
  ASSESSMENTS: { parse: parseAssessmentsInput, generate: generateAssessments },
};

function buildMentorAiCompletedEvent({
  jobId = null,
  jobType = null,
  status,
  draftPayload = null,
  errorMessage = null,
}) {
  return {
    jobId: jobId ? String(jobId) : null,
    jobType: jobType ? String(jobType) : null,
    status,
    draftPayload,
    errorMessage,
  };
}

async function handleMentorAiMessage({ partition, message }) {
  const rawValue = message.value?.toString();
  if (!rawValue) return;

  let payload;
  try {
    payload = JSON.parse(rawValue);
  } catch (err) {
    console.error("[Kafka] Invalid mentor AI JSON, moving to DLT:", err.message);
    await publishEvent(TOPICS.MENTOR_AI_REQUESTED_DLT, "invalid-json", "dlq.parse_error", {
      rawValue,
      error: err.message,
    });
    return;
  }

  const jobId = typeof payload.jobId === "string" ? payload.jobId.trim() : "";
  const jobType = typeof payload.jobType === "string" ? payload.jobType.trim().toUpperCase() : "";
  const job = JOB_HANDLERS[jobType];

  if (!jobId || !job) {
    const errorMessage = !jobId
      ? "Missing required field: jobId"
      : `Unsupported mentor AI jobType: ${jobType || "missing"}`;
    console.error("[Kafka] Invalid mentor AI payload:", errorMessage);
    await publishEvent(TOPICS.MENTOR_AI_REQUESTED_DLT, jobId || "unknown", "dlq.validation_error", {
      payload,
      error: errorMessage,
    });
    if (jobId) {
      await publishRaw(
        TOPICS.MENTOR_AI_COMPLETED,
        jobId,
        buildMentorAiCompletedEvent({ jobId, jobType: jobType || null, status: "FAILED", errorMessage })
      );
    }
    return;
  }

  const { input, error } = job.parse(payload);
  if (error) {
    console.error("[Kafka] Mentor AI validation failed:", error);
    await publishEvent(TOPICS.MENTOR_AI_REQUESTED_DLT, jobId, "dlq.validation_error", {
      payload,
      error,
    });
    await publishRaw(
      TOPICS.MENTOR_AI_COMPLETED,
      jobId,
      buildMentorAiCompletedEvent({ jobId, jobType, status: "FAILED", errorMessage: error })
    );
    return;
  }

  try {
    const draftPayload = await job.generate(input);
    console.log(`[Kafka] Completed mentor AI job=${jobId} type=${jobType} (partition=${partition})`);

    await publishRaw(
      TOPICS.MENTOR_AI_COMPLETED,
      jobId,
      buildMentorAiCompletedEvent({ jobId, jobType, status: "COMPLETED", draftPayload })
    );
  } catch (err) {
    console.error(`[Kafka] Mentor AI job=${jobId} failed, sending to DLT:`, err.message);
    await publishEvent(TOPICS.MENTOR_AI_REQUESTED_DLT, jobId, "dlq.processing_error", {
      payload,
      error: err.message,
    });
    await publishRaw(
      TOPICS.MENTOR_AI_COMPLETED,
      jobId,
      buildMentorAiCompletedEvent({ jobId, jobType, status: "FAILED", errorMessage: err.message })
    );
  }
}

module.exports = {
  buildMentorAiCompletedEvent,
  handleMentorAiMessage,
};
