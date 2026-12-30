const DIFFICULTY_LEVELS = new Set(["BEGINNER", "INTERMEDIATE", "ADVANCED"]);

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeDifficulty(value, fallback = "BEGINNER") {
  const level = text(value).toUpperCase();
  return DIFFICULTY_LEVELS.has(level) ? level : fallback;
}

// Lowercase kebab-case; keeps "C", "C++", and "C#" distinct
function slugify(value) {
  return text(value)
    .toLowerCase()
    .replace(/\+/g, " plus ")
    .replace(/#/g, " sharp ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function isValidUserId(value) {
  return (
    value !== undefined &&
    value !== null &&
    (typeof value === "string" || typeof value === "number") &&
    String(value).trim().length > 0
  );
}

module.exports = {
  DIFFICULTY_LEVELS,
  text,
  normalizeDifficulty,
  slugify,
  isValidUserId,
};
