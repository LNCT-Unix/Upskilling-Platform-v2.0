import mongoose from "mongoose";

const questionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    question: { type: String, required: true },
    type: { type: String, enum: ["mcq", "short_answer", "coding"], required: true },
    options: { type: [String], default: [] },
    expectedAnswer: { type: String, required: true },
    rubric: { type: String, default: "" },
    referencedFile: { type: String, default: "" },
  },
  { _id: false }
);

const evaluationSchema = new mongoose.Schema(
  {
    passed: { type: Boolean, default: false },
    score: { type: Number, default: 0 },
    feedback: { type: [String], default: [] },
  },
  { _id: false }
);

const attemptSchema = new mongoose.Schema(
  {
    attemptNumber: { type: Number, required: true, min: 1 },
    submissionId: { type: String, default: null },
    userAnswers: { type: [String], default: [] },
    evaluation: { type: evaluationSchema, default: () => ({}) },
    submittedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const verificationSessionSchema = new mongoose.Schema(
  {
    userId: { type: String, default: null, index: true },
    requestId: { type: String, default: null },
    skillId: { type: String, default: null, index: true },
    skillSlug: { type: String, default: null, index: true },
    repositoryFullName: { type: String, required: true, index: true },
    branch: { type: String, default: "main" },
    commitSha: { type: String, required: true },
    targetPath: { type: String, default: "" },
    topicOrMilestone: { type: String, default: "" },
    source: { type: String, enum: ["webhook", "manual", "kafka"], default: "manual" },
    verification: {
      passedCodeCheck: { type: Boolean, required: true },
      confidence: { type: Number, min: 0, max: 1 },
      summary: { type: String, default: "" },
      detectedConcepts: { type: [String], default: [] },
    },
    questions: { type: [questionSchema], default: [] },
    userAnswers: { type: [String], default: [] },
    evaluation: { type: evaluationSchema, default: () => ({}) },
    attemptsUsed: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 3, min: 1 },
    attempts: { type: [attemptSchema], default: [] },
    status: {
      type: String,
      enum: ["CODE_REJECTED", "PENDING_QUIZ", "PASSED", "FAILED"],
      default: "PENDING_QUIZ",
    },
  },
  { timestamps: true }
);

verificationSessionSchema.index(
  { userId: 1, requestId: 1 },
  {
    unique: true,
    partialFilterExpression: { requestId: { $type: "string" } },
  }
);

const VerificationSession = mongoose.model("VerificationSession", verificationSessionSchema);

export default VerificationSession;