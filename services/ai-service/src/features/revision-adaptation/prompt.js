const ADAPTATION_PROMPT_VERSION = (process.env.PROMPT_VERSION || "milestone-adaptation-v2").trim();

function buildAdaptationPrompt({
  displaySkill,
  skillSlug,
  score,
  totalQuestions,
  wrongQuestions,
  existingTopics,
  existingResourceUrls,
}) {
  return `Create a focused study recovery plan for a learner who failed the "${displaySkill}" (${skillSlug}) milestone (${score}/${totalQuestions}).

Missed questions:
${JSON.stringify(wrongQuestions)}

Existing roadmap topics:
${JSON.stringify(existingTopics)}

Do NOT repeat these URLs:
${JSON.stringify(existingResourceUrls)}

Return a JSON object with this exact shape:
{
  "summary": "Brief diagnostic summary of gaps to reinforce",
  "topics": [
    {
      "topicId": "topic-1",
      "name": "Clear topic name",
      "reason": "Why this topic matters based on missed questions",
      "keyPoints": ["Concise takeaway 1", "Concise takeaway 2"],
      "resources": [
        {
          "title": "Resource title",
          "url": "https://...",
          "type": "video | tutorial | documentation | article | course",
          "platform": "Source name",
          "description": "What the learner will gain"
        }
      ]
    }
  ],
  "checklist": [
    { "itemId": "check-1", "topicId": "topic-1", "task": "Concrete action step" }
  ]
}

Guidelines:
- Include 2-4 focused topics with 2-4 keyPoints and 1-3 real https:// resources each.
- Include 4-6 actionable checklist items linked to a valid topicId.`;
}

module.exports = {
  ADAPTATION_PROMPT_VERSION,
  buildAdaptationPrompt,
};
