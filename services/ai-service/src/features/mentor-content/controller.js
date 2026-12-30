const { generateSkills, generateAssessments } = require("./service");

// Responses mirror the gateway's MentorAiCompletedEvent shape
function mentorAiHandler(jobType, generate) {
  return async (req, res) => {
    const { jobId } = req.mentorAiInput;
    try {
      const draftPayload = await generate(req.mentorAiInput);
      return res.status(200).json({
        jobId,
        jobType,
        status: "COMPLETED",
        draftPayload,
        errorMessage: null,
      });
    } catch (error) {
      console.error(`Mentor AI ${jobType} error:`, error);
      const statusCode = error.statusCode === 502 ? 502 : 500;
      return res.status(statusCode).json({
        jobId,
        jobType,
        status: "FAILED",
        draftPayload: null,
        errorMessage: statusCode === 502 ? error.message : "Failed to generate mentor content",
      });
    }
  };
}

module.exports = {
  handleSkillGeneration: mentorAiHandler("SKILLS", generateSkills),
  handleAssessmentGeneration: mentorAiHandler("ASSESSMENTS", generateAssessments),
};
