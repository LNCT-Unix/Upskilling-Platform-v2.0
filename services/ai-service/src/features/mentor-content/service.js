const { callGroqJson } = require("../../shared/llmClient");
const { buildSkillGenerationPrompt, buildAssessmentGenerationPrompt } = require("./prompts");
const { sanitizeSkills, sanitizeQuestions } = require("./sanitize");

const MENTOR_AI_OPTIONS = {
  systemPrompt:
    "You are an expert curriculum designer and assessment author. Respond ONLY with a valid JSON object matching the exact structure shown in the prompt.",
  maxTokens: 8192,
  label: "mentor content",
};

async function generateSkills(input) {
  const parsed = await callGroqJson(
    buildSkillGenerationPrompt(input),
    input.mentorId,
    MENTOR_AI_OPTIONS
  );
  return {
    editable: true,
    autoPublished: false,
    skills: sanitizeSkills(parsed, input.existingSkills, input.skillCount),
  };
}

async function generateAssessments(input) {
  const parsed = await callGroqJson(
    buildAssessmentGenerationPrompt(input),
    input.mentorId,
    MENTOR_AI_OPTIONS
  );
  return {
    questions: sanitizeQuestions(parsed, input.difficultyLevel, input.questionCount),
  };
}

module.exports = {
  generateSkills,
  generateAssessments,
};
