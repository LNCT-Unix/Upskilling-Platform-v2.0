const { createAiError } = require("../../shared/llmClient");
const { text, slugify, normalizeDifficulty } = require("../../shared/textUtils");

const OPTION_KEYS = ["A", "B", "C", "D", "E", "F"];

// Drops any prerequisite edge that would close a cycle
function removeCycles(skills) {
  const graph = new Map(skills.map((s) => [s.slug, []]));
  const reaches = (from, target, seen = new Set()) => {
    if (from === target) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (graph.get(from) || []).some((next) => reaches(next, target, seen));
  };

  for (const skill of skills) {
    for (const prerequisite of skill.prerequisiteSlugs) {
      if (!reaches(prerequisite, skill.slug)) {
        graph.get(skill.slug).push(prerequisite);
      }
    }
    skill.prerequisiteSlugs = graph.get(skill.slug);
  }
}

function sanitizeSkills(parsed, existingSkills = [], limit = Infinity) {
  if (!Array.isArray(parsed?.skills)) {
    throw createAiError("AI returned no skills");
  }

  const aliases = new Map();
  const takenNames = new Set();
  const takenSlugs = new Set();

  for (const existing of existingSkills) {
    const slug = text(existing?.slug) || slugify(existing?.name);
    if (!slug) continue;
    takenSlugs.add(slug);
    takenNames.add(text(existing?.name).toLowerCase());
    aliases.set(slugify(slug), slug);
  }

  const accepted = [];
  for (const raw of parsed.skills) {
    if (accepted.length >= limit) break;
    const name = text(raw?.name);
    const slug = slugify(raw?.slug) || slugify(name);
    if (!name || !slug || takenNames.has(name.toLowerCase()) || takenSlugs.has(slug)) {
      continue;
    }
    takenNames.add(name.toLowerCase());
    takenSlugs.add(slug);
    aliases.set(slugify(slug), slug);
    accepted.push({ raw, name, slug });
  }

  if (accepted.length === 0) {
    throw createAiError("AI returned no new valid skills");
  }

  const skills = accepted.map(({ raw, name, slug }, i) => {
    const wanted = Array.isArray(raw.prerequisiteSlugs) ? raw.prerequisiteSlugs : [];
    const prerequisiteSlugs = wanted
      .map((p) => aliases.get(slugify(p)))
      .filter((p) => p && p !== slug);

    return {
      name,
      slug,
      description: text(raw.description),
      difficultyLevel: normalizeDifficulty(raw.difficultyLevel),
      sortOrder: Number.isInteger(raw.sortOrder) ? raw.sortOrder : i + 1,
      prerequisiteSlugs: [...new Set(prerequisiteSlugs)],
    };
  });

  removeCycles(skills);
  return skills;
}

// Returns options as { A, B, ... } plus the letter of the correct one, or null
function normalizeQuestionOptions(rawOptions, rawAnswer) {
  if (!rawOptions || typeof rawOptions !== "object") return null;

  const entries = Array.isArray(rawOptions)
    ? rawOptions.map((value, i) => [OPTION_KEYS[i], value])
    : Object.entries(rawOptions);
  const cleaned = entries.map(([key, value]) => [key, String(value ?? "").trim()]);
  const values = cleaned.map(([, value]) => value.toLowerCase());

  if (cleaned.length < 2 || cleaned.length > OPTION_KEYS.length) return null;
  if (values.some((v) => !v) || new Set(values).size !== values.length) return null;

  const answer = String(rawAnswer ?? "").trim().toLowerCase();
  if (!answer) return null;

  // Match option text first, then the original key
  let index = values.indexOf(answer);
  if (index === -1) {
    index = cleaned.findIndex(([key]) => String(key).toLowerCase() === answer);
  }
  if (index === -1) return null;

  return {
    options: Object.fromEntries(cleaned.map(([, value], i) => [OPTION_KEYS[i], value])),
    correctAnswer: OPTION_KEYS[index],
  };
}

function sanitizeQuestions(parsed, defaultDifficulty = "BEGINNER", limit = Infinity) {
  if (!Array.isArray(parsed?.questions)) {
    throw createAiError("AI returned no questions");
  }

  const seen = new Set();
  const questions = [];

  for (const raw of parsed.questions) {
    if (questions.length >= limit) break;
    const questionText = text(raw?.questionText);
    const choice = normalizeQuestionOptions(raw?.options, raw?.correctAnswer);
    if (!questionText || !choice || seen.has(questionText.toLowerCase())) continue;
    seen.add(questionText.toLowerCase());

    const b = Number(raw.difficultyParameter);
    questions.push({
      questionText,
      questionType: "MCQ",
      ...choice,
      explanation: text(raw.explanation),
      difficulty: normalizeDifficulty(raw.difficulty, defaultDifficulty),
      difficultyParameter: Number.isFinite(b) ? Math.min(2, Math.max(-2, b)) : 0,
    });
  }

  if (questions.length === 0) {
    throw createAiError("AI returned no valid questions");
  }
  return questions;
}

module.exports = {
  removeCycles,
  sanitizeSkills,
  normalizeQuestionOptions,
  sanitizeQuestions,
};
