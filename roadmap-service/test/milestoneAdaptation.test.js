const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const { validateAndSanitizeAdaptation } = require("../src/services/aiService.js");
const { validateMilestoneFailedRequest } = require("../src/middlewares/validateRoadmapRequest.js");
const MilestoneAdaptation = require("../src/models/MilestoneAdaptation.js");
const controller = require("../src/controllers/roadmapController.js");

function mockRes() {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.body = payload;
    return res;
  };
  return res;
}

test("validateMilestoneFailedRequest rejects missing skill identifier", () => {
  const req = { body: { userId: "user-1" } };
  const res = mockRes();
  let nextCalled = false;

  validateMilestoneFailedRequest(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
});

test("validateMilestoneFailedRequest accepts valid failed milestone payload", () => {
  const req = {
    body: {
      userId: "user-1",
      skillSlug: "spring-framework-ioc",
      skillName: "Spring Framework IoC",
      score: 4,
      totalQuestions: 8,
      wrongQuestions: [{ questionText: "What is ApplicationContext?" }],
      existingTopics: ["IoC container", "BeanFactory"],
      existingResourceUrls: ["https://docs.spring.io/old"]
    }
  };
  const res = mockRes();
  let nextCalled = false;

  validateMilestoneFailedRequest(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
});

test("validateAndSanitizeAdaptation filters seen URLs and builds unchecked checklist", () => {
  const parsed = {
    summary: "Focus on IoC container lifecycle and constructor injection.",
    topics: [
      {
        topicId: "topic-1",
        name: "ApplicationContext vs BeanFactory",
        reason: "Missed question on eager vs lazy initialization",
        keyPoints: ["Eager singleton creation", "BeanPostProcessor support"],
        resources: [
          {
            title: "Already Seen Doc",
            url: "https://docs.spring.io/old",
            type: "documentation",
            platform: "Spring",
            description: "Old"
          },
          {
            title: "Alternative Conceptual Video",
            url: "https://www.youtube.com/watch?v=If1Lw4pLLEo",
            type: "video",
            platform: "YouTube",
            description: "Visual IoC explanation"
          }
        ]
      }
    ],
    checklist: [
      { itemId: "check-1", topicId: "topic-1", task: "Watch IoC container walkthrough" },
      { itemId: "check-2", topicId: "unknown-topic", task: "Write 2 constructor-injected beans" }
    ]
  };

  const result = validateAndSanitizeAdaptation(parsed, ["https://docs.spring.io/old"]);

  assert.equal(result.topics.length, 1);
  assert.equal(result.topics[0].resources.length, 1);
  assert.equal(result.topics[0].resources[0].url, "https://www.youtube.com/watch?v=If1Lw4pLLEo");
  assert.equal(result.checklist.length, 2);
  assert.equal(result.checklist[0].completed, false);
  assert.equal(result.checklist[0].topicId, "topic-1");
  assert.equal(result.checklist[1].topicId, null);
});

test("handleMilestoneFailure returns 200 on duplicate attemptId without calling AI", async () => {
  const existingDoc = { _id: "adapt-1", userId: "user-1", attemptId: "att-1", status: "ACTIVE" };
  const origFindOne = MilestoneAdaptation.findOne;
  MilestoneAdaptation.findOne = async () => existingDoc;

  try {
    const req = {
      body: {
        userId: "user-1",
        skillSlug: "spring-framework-ioc",
        attemptId: "att-1"
      }
    };
    const res = mockRes();
    await controller.handleMilestoneFailure(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { success: true, data: existingDoc });
  } finally {
    MilestoneAdaptation.findOne = origFindOne;
  }
});

test("updateAdaptationChecklist toggles item and updates percentComplete", async () => {
  const validObjectId = new mongoose.Types.ObjectId().toString();
  let saved = false;
  const mockAdaptation = {
    _id: validObjectId,
    userId: "user-1",
    percentComplete: 0,
    checklist: [
      { itemId: "check-1", task: "Task 1", completed: false },
      { itemId: "check-2", task: "Task 2", completed: false }
    ],
    async save() {
      saved = true;
    }
  };

  const origFindOne = MilestoneAdaptation.findOne;
  MilestoneAdaptation.findOne = async () => mockAdaptation;

  try {
    const req = {
      params: { adaptationId: validObjectId },
      userId: "user-1",
      body: { itemId: "check-1", completed: true }
    };
    const res = mockRes();
    await controller.updateAdaptationChecklist(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(saved, true);
    assert.equal(mockAdaptation.checklist[0].completed, true);
    assert.equal(mockAdaptation.percentComplete, 50);
  } finally {
    MilestoneAdaptation.findOne = origFindOne;
  }
});

test("getMilestoneAdaptations returns single active adaptation when skillSlug is provided", async () => {
  const activeDoc = { _id: "adapt-1", userId: "user-1", skillSlug: "loops", status: "ACTIVE" };
  const origFindOne = MilestoneAdaptation.findOne;
  MilestoneAdaptation.findOne = () => ({ sort: async () => activeDoc });

  try {
    const req = { userId: "user-1", query: { skillSlug: "loops" } };
    const res = mockRes();
    await controller.getMilestoneAdaptations(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { success: true, data: activeDoc });
  } finally {
    MilestoneAdaptation.findOne = origFindOne;
  }
});
