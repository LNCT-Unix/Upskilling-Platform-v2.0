const test = require("node:test");
const assert = require("node:assert/strict");

const { parseJson } = require("../src/shared/llmClient");
const { slugify, normalizeDifficulty, isValidUserId } = require("../src/shared/textUtils");
const {
  validateAndSanitizeAdaptation,
} = require("../src/features/revision-adaptation/sanitize");
const {
  sanitizeSkills,
  normalizeQuestionOptions,
  sanitizeQuestions,
} = require("../src/features/mentor-content/sanitize");
const {
  parseSkillsInput,
  parseAssessmentsInput,
} = require("../src/features/mentor-content/validator");
const {
  validateMilestoneFailedRequest,
} = require("../src/features/revision-adaptation/validator");

test("textUtils: slugify keeps C, C++, and C# distinct", () => {
  assert.equal(slugify("C"), "c");
  assert.equal(slugify("C++"), "c-plus-plus");
  assert.equal(slugify("C#"), "c-sharp");
  assert.equal(slugify("Spring Boot REST!"), "spring-boot-rest");
});

test("textUtils: normalizeDifficulty and isValidUserId", () => {
  assert.equal(normalizeDifficulty("intermediate"), "INTERMEDIATE");
  assert.equal(normalizeDifficulty("invalid", "ADVANCED"), "ADVANCED");
  assert.equal(isValidUserId("user-1"), true);
  assert.equal(isValidUserId(42), true);
  assert.equal(isValidUserId("   "), false);
  assert.equal(isValidUserId(null), false);
});

test("llmClient: parseJson handles fenced JSON and throws 502 on malformed JSON", () => {
  assert.deepEqual(parseJson("```json\n{\"ok\":true}\n```"), { ok: true });
  assert.deepEqual(parseJson("Result: {\"a\":1}"), { a: 1 });
  assert.throws(
    () => parseJson("not json {broken}"),
    (err) => err.statusCode === 502 && err.message === "AI returned malformed JSON"
  );
});

test("revisionAdaptationService: sanitizes topics, filters excluded HTTPS URLs, builds fallback checklist", () => {
  const result = validateAndSanitizeAdaptation(
    {
      summary: "Focus on DI",
      topics: [
        {
          topicId: "t1",
          name: "IoC",
          keyPoints: ["  Beans  ", ""],
          resources: [
            { title: "Old", url: "https://old.example.com", type: "article" },
            { title: "Insecure", url: "http://insecure.example.com", type: "article" },
            { title: "New", url: "https://docs.spring.io/ioc", type: "unknown" },
          ],
        },
      ],
      checklist: [],
    },
    ["https://old.example.com"]
  );

  assert.equal(result.topics.length, 1);
  assert.deepEqual(result.topics[0].keyPoints, ["Beans"]);
  assert.equal(result.topics[0].resources.length, 1);
  assert.equal(result.topics[0].resources[0].url, "https://docs.spring.io/ioc");
  assert.equal(result.topics[0].resources[0].type, "article");
  assert.equal(result.checklist.length, 1);
  assert.equal(result.checklist[0].topicId, "t1");
  assert.equal(result.checklist[0].completed, false);
});

test("mentorContentService: sanitizeSkills removes duplicates and cycles", () => {
  const skills = sanitizeSkills(
    {
      skills: [
        { name: "Docker", slug: "docker", prerequisiteSlugs: ["kubernetes"] },
        { name: "Kubernetes", slug: "kubernetes", prerequisiteSlugs: ["docker"] },
        { name: "Existing", slug: "java", prerequisiteSlugs: [] },
      ],
    },
    [{ name: "Existing", slug: "java" }],
    5
  );

  assert.equal(skills.length, 2);
  const docker = skills.find((s) => s.slug === "docker");
  const k8s = skills.find((s) => s.slug === "kubernetes");
  assert.ok(!(docker.prerequisiteSlugs.includes("kubernetes") && k8s.prerequisiteSlugs.includes("docker")));
});

test("mentorContentService: normalizeQuestionOptions & sanitizeQuestions clamp IRT b-parameter", () => {
  const normalized = normalizeQuestionOptions(["One", "Two", "Three", "Four"], "Two");
  assert.deepEqual(normalized, {
    options: { A: "One", B: "Two", C: "Three", D: "Four" },
    correctAnswer: "B",
  });

  const questions = sanitizeQuestions(
    {
      questions: [
        {
          questionText: "What is HTTP 200?",
          options: { A: "OK", B: "Created", C: "Moved", D: "Error" },
          correctAnswer: "A",
          difficultyParameter: 5.5,
        },
        {
          questionText: "What is HTTP 200?",
          options: { A: "OK", B: "Created" },
          correctAnswer: "A",
        },
      ],
    },
    "INTERMEDIATE",
    5
  );

  assert.equal(questions.length, 1);
  assert.equal(questions[0].difficulty, "INTERMEDIATE");
  assert.equal(questions[0].difficultyParameter, 2);
});

test("validators: parseSkillsInput, parseAssessmentsInput, and validateMilestoneFailedRequest", () => {
  assert.equal(parseSkillsInput({}).error, "trackName is required");
  assert.equal(parseSkillsInput({ trackName: "Java", skillCount: 25 }).error, "skillCount must be an integer from 1 to 20");
  assert.equal(parseAssessmentsInput({ trackName: "Java" }).error, "skillName is required");

  let nextCalled = false;
  let statusCode = null;
  let jsonBody = null;
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      jsonBody = body;
      return this;
    },
  };

  validateMilestoneFailedRequest({ body: { userId: "u1" } }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(statusCode, 400);
  assert.match(jsonBody.message, /skillSlug/);

  validateMilestoneFailedRequest({ body: { userId: "u1", skillSlug: "java-basics" } }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
});
