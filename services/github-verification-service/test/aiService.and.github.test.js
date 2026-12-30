import test from "node:test";
import assert from "node:assert/strict";
import { validateAndSanitizeVerification, evaluateAnswers } from "../src/services/aiService.js";
import { parseGithubUrl } from "../src/utils/parseGithubUrl.js";
import { fetchRepoFiles } from "../src/services/githubService.js";
import { handleKafkaMessage } from "../src/kafka/consumer.js";
import TOPICS from "../src/kafka/topics.js";

test("validateAndSanitizeVerification keeps coding, mcq, and short_answer types", () => {
  const result = validateAndSanitizeVerification(
    {
      verification: {
        passedCodeCheck: true,
        confidence: 0.9,
        summary: "Good repository",
        detectedConcepts: ["Java", "REST"],
      },
      questions: [
        {
          id: "q1",
          question: "Add null validation to handleCreate",
          type: "coding",
          options: [],
          expectedAnswer: "if (!req.body) return res.status(400).end();",
          rubric: "Checks null body and returns 400",
          referencedFile: "src/app.js",
        },
        {
          id: "q2",
          question: "Which status code is returned?",
          type: "mcq",
          options: ["200 OK", "201 Created", "400 Bad Request", "404 Not Found"],
          expectedAnswer: "B",
          rubric: "Identifies 201 Created",
          referencedFile: "src/app.js",
        },
        {
          id: "q3",
          question: "Why is timingSafeEqual used?",
          type: "short_answer",
          options: [],
          expectedAnswer: "To prevent timing attacks",
          rubric: "Explains constant-time comparison",
          referencedFile: "src/auth.js",
        },
      ],
    },
    ["src/app.js", "src/auth.js"]
  );

  assert.equal(result.questions.length, 3);
  assert.equal(result.questions[0].type, "coding");
  assert.equal(result.questions[1].type, "mcq");
  assert.equal(result.questions[1].options.length, 4);
  assert.equal(result.questions[1].expectedAnswer, "201 Created");
  assert.equal(result.questions[2].type, "short_answer");
});

test("evaluateAnswers grades mcq-only assessments deterministically without Groq", async () => {
  const evaluation = await evaluateAnswers({
    questions: [
      {
        id: "q1",
        type: "mcq",
        question: "Pick B",
        options: ["Alpha", "Beta", "Gamma", "Delta"],
        expectedAnswer: "Beta",
        referencedFile: "src/index.js",
      },
    ],
    userAnswers: ["B"],
  });

  assert.equal(evaluation.passed, true);
  assert.equal(evaluation.score, 100);
});

test("parseGithubUrl supports SSH URLs and rejects non-github SSH hosts", () => {
  assert.deepEqual(parseGithubUrl("git@github.com:octocat/hello-world.git"), {
    owner: "octocat",
    repo: "hello-world",
    branch: null,
    targetPath: "",
  });

  assert.throws(
    () => parseGithubUrl("git@gitlab.com:octocat/hello-world.git"),
    /Only github\.com URLs are supported/
  );
});

test("fetchRepoFiles skips missing/empty files and continues fetching readable ones", async () => {
  const octokit = {
    rest: {
      repos: {
        getContent: async ({ path }) => {
          if (path === "broken.js") {
            const err = new Error("Not found");
            err.status = 404;
            throw err;
          }
          if (path === "empty.js") {
            return { data: { type: "file", content: "" } };
          }
          return {
            data: {
              type: "file",
              content: Buffer.from(`// ${path}\nexport const ok = true;\n`).toString("base64"),
            },
          };
        },
      },
    },
  };

  const files = await fetchRepoFiles(octokit, {
    owner: "octocat",
    repo: "demo",
    branch: "main",
    candidatePaths: ["broken.js", "empty.js", "a.js", "b.js"],
  });

  assert.deepEqual(
    files.map((f) => f.filename),
    ["a.js", "b.js"]
  );
});

test("consumer emits eventId and skips FAILED reply on 403 unauthorized submission", async () => {
  const rawCalls = [];
  const eventCalls = [];
  const deps = {
    createOrGetVerificationSession: async () => {},
    evaluateSessionAnswers: async () => {
      const err = new Error("Session does not belong to this user");
      err.statusCode = 403;
      throw err;
    },
    publishRaw: async (topic, key, data) => rawCalls.push({ topic, key, data }),
    publishEvent: async (topic, key, eventType, payload) =>
      eventCalls.push({ topic, key, eventType, payload }),
  };

  await handleKafkaMessage(
    {
      topic: TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED,
      partition: 0,
      message: {
        value: Buffer.from(
          JSON.stringify({
            submissionId: "sub-403",
            sessionId: "67b000000000000000000010",
            userId: "attacker-user",
            userAnswers: ["a", "b", "c"],
          })
        ),
      },
    },
    deps
  );

  assert.equal(eventCalls.length, 1);
  assert.equal(eventCalls[0].topic, TOPICS.GITHUB_VERIFICATION_SUBMISSION_REQUESTED_DLT);
  assert.equal(rawCalls.length, 0);
});
