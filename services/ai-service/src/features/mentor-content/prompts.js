function buildSkillGenerationPrompt({
  trackName,
  trackDescription,
  prompt,
  targetLevel,
  skillCount,
  existingSkills,
}) {
  return `Design ${skillCount} new skills for the learning track "${trackName}".

Track description: ${trackDescription || "(none)"}
Mentor instructions: ${prompt || "(none)"}
Target level: ${targetLevel}

Skills already in the track (do NOT repeat them; you may use their slugs as prerequisites):
${JSON.stringify(existingSkills)}

Return a JSON object with this exact shape:
{
  "skills": [
    {
      "name": "Skill name",
      "slug": "skill-name",
      "description": "What the learner will be able to do",
      "difficultyLevel": "BEGINNER | INTERMEDIATE | ADVANCED",
      "sortOrder": 1,
      "prerequisiteSlugs": []
    }
  ]
}

Guidelines:
- Names and slugs must be unique; slugs are lowercase kebab-case.
- prerequisiteSlugs may only use slugs of existing skills or of other skills in this response.
- No skill may depend on itself, and prerequisites must never form a cycle.`;
}

function buildAssessmentGenerationPrompt({
  trackName,
  skillName,
  skillDescription,
  difficultyLevel,
  questionCount,
  prompt,
}) {
  return `Write ${questionCount} multiple-choice questions assessing the skill "${skillName}" in the track "${trackName}".

Skill description: ${skillDescription || "(none)"}
Difficulty level: ${difficultyLevel}
Mentor instructions: ${prompt || "(none)"}

Return a JSON object with this exact shape:
{
  "questions": [
    {
      "questionText": "Question",
      "questionType": "MCQ",
      "options": { "A": "...", "B": "...", "C": "...", "D": "..." },
      "correctAnswer": "B",
      "explanation": "Why the answer is correct",
      "difficulty": "BEGINNER | INTERMEDIATE | ADVANCED",
      "difficultyParameter": 0.0
    }
  ]
}

Guidelines:
- Exactly one option is correct; correctAnswer is its letter.
- Vary which letter is correct.
- difficultyParameter is the IRT b-parameter, a number from -2.0 (easy) to 2.0 (hard).`;
}

module.exports = {
  buildSkillGenerationPrompt,
  buildAssessmentGenerationPrompt,
};
