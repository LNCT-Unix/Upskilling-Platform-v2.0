import test from "node:test";
import assert from "node:assert/strict";
import { evaluateSessionAnswers, getAttemptSummary } from "../src/services/verificationService.js";

function createFakeSession(overrides = {}) {
  const session = {
    _id: "67b000000000000000000099",
    userId: "user-123",
    repositoryFullName: "developit/mitt",
    branch: "main",
    commitSha: "abc123",
    topicOrMilestone: "TypeScript event emitter",
    questions: [
      { id: "q1", question: "Q1?", type: "short_answer", expectedAnswer: "A1", rubric: "" },
      { id: "q2", question: "Q2?", type: "mcq", options: ["A", "B"], expectedAnswer: "A", rubric: "" },
      { id: "q3", question: "Q3?", type: "short_answer", expectedAnswer: "A3", rubric: "" },
    ],
    userAnswers: [],
    evaluation: { passed: false, score: 0, feedback: [] },
    attemptsUsed: 0,
    maxAttempts: 3,
    attempts: [],
    status: "PENDING_QUIZ",
    saveCount: 0,
    async save() {
      this.saveCount += 1;
      return this;
    },
    ...overrides,
  };
  return session;
}

test("keeps session in PENDING_QUIZ after 1st and 2nd failed attempts, marks FAILED on 3rd", async () => {
  const session = createFakeSession();
  const deps = {
    VerificationSessionModel: { findById: async () => session },
    evaluateAnswersFn: async () => ({
      passed: false,
      score: 40,
      feedback: ["Incorrect", "Incorrect", "Incorrect"],
    }),
  };

  // Attempt 1 fails -> remains PENDING_QUIZ, not terminal
  const res1 = await evaluateSessionAnswers(
    { sessionId: "67b000000000000000000099", userId: "user-123", userAnswers: ["1", "B", "3"] },
    deps
  );
  assert.equal(res1.passed, false);
  assert.equal(res1.isTerminal, false);
  assert.equal(session.status, "PENDING_QUIZ");
  assert.equal(res1.attemptsUsed, 1);
  assert.equal(res1.attemptsRemaining, 2);
  assert.equal(session.attempts.length, 1);

  // Attempt 2 fails -> remains PENDING_QUIZ, not terminal
  const res2 = await evaluateSessionAnswers(
    { sessionId: "67b000000000000000000099", userId: "user-123", userAnswers: ["1", "B", "3"] },
    deps
  );
  assert.equal(res2.passed, false);
  assert.equal(res2.isTerminal, false);
  assert.equal(session.status, "PENDING_QUIZ");
  assert.equal(res2.attemptsUsed, 2);
  assert.equal(res2.attemptsRemaining, 1);
  assert.equal(session.attempts.length, 2);

  // Attempt 3 fails -> becomes FAILED, terminal
  const res3 = await evaluateSessionAnswers(
    { sessionId: "67b000000000000000000099", userId: "user-123", userAnswers: ["1", "B", "3"] },
    deps
  );
  assert.equal(res3.passed, false);
  assert.equal(res3.isTerminal, true);
  assert.equal(session.status, "FAILED");
  assert.equal(res3.attemptsUsed, 3);
  assert.equal(res3.attemptsRemaining, 0);
  assert.equal(session.attempts.length, 3);

  // Attempt 4 is rejected
  await assert.rejects(
    () =>
      evaluateSessionAnswers(
        { sessionId: "67b000000000000000000099", userId: "user-123", userAnswers: ["1", "A", "3"] },
        deps
      ),
    (err) => err.statusCode === 400 && /not awaiting answers/i.test(err.message)
  );
});

test("allows passing on 2nd or 3rd attempt and marks session PASSED", async () => {
  const session = createFakeSession();
  let callCount = 0;
  const deps = {
    VerificationSessionModel: { findById: async () => session },
    evaluateAnswersFn: async () => {
      callCount += 1;
      if (callCount < 3) {
        return { passed: false, score: 50, feedback: ["Wrong", "Wrong", "Wrong"] };
      }
      return { passed: true, score: 90, feedback: ["Good", "Good", "Good"] };
    },
  };

  await evaluateSessionAnswers(
    { sessionId: "67b000000000000000000099", userId: "user-123", userAnswers: ["x", "B", "z"] },
    deps
  );
  await evaluateSessionAnswers(
    { sessionId: "67b000000000000000000099", userId: "user-123", userAnswers: ["x", "B", "z"] },
    deps
  );

  const res3 = await evaluateSessionAnswers(
    { sessionId: "67b000000000000000000099", userId: "user-123", userAnswers: ["A1", "A", "A3"] },
    deps
  );

  assert.equal(res3.passed, true);
  assert.equal(res3.isTerminal, true);
  assert.equal(session.status, "PASSED");
  assert.equal(res3.attemptsUsed, 3);
  assert.equal(res3.attemptsRemaining, 0);
  assert.equal(session.attempts.length, 3);
  assert.equal(session.attempts[2].attemptNumber, 3);
  assert.equal(session.attempts[2].evaluation.score, 90);

  // Subsequent submission after passing is rejected
  await assert.rejects(
    () =>
      evaluateSessionAnswers(
        { sessionId: "67b000000000000000000099", userId: "user-123", userAnswers: ["A1", "A", "A3"] },
        deps
      ),
    (err) => err.statusCode === 400 && /PASSED/.test(err.message)
  );
});

test("getAttemptSummary returns 0 remaining for CODE_REJECTED sessions", () => {
  assert.deepEqual(
    getAttemptSummary({ status: "CODE_REJECTED", attemptsUsed: 0, maxAttempts: 3 }),
    { attemptsUsed: 0, maxAttempts: 3, attemptsRemaining: 0 }
  );
});

test("reuses existing attempt when duplicate submissionId is delivered", async () => {
  const session = createFakeSession();
  let evalCalls = 0;
  const deps = {
    VerificationSessionModel: { findById: async () => session },
    evaluateAnswersFn: async () => {
      evalCalls += 1;
      return { passed: false, score: 45, feedback: ["Miss", "Miss", "Miss"] };
    },
  };

  const first = await evaluateSessionAnswers(
    {
      sessionId: "67b000000000000000000099",
      userId: "user-123",
      userAnswers: ["1", "B", "3"],
      submissionId: "sub-dup-1",
    },
    deps
  );
  const second = await evaluateSessionAnswers(
    {
      sessionId: "67b000000000000000000099",
      userId: "user-123",
      userAnswers: ["1", "B", "3"],
      submissionId: "sub-dup-1",
    },
    deps
  );

  assert.equal(evalCalls, 1);
  assert.equal(first.reused, false);
  assert.equal(second.reused, true);
  assert.equal(second.attemptsUsed, 1);
  assert.equal(second.attemptsRemaining, 2);
  assert.equal(second.evaluation.score, 45);
});
