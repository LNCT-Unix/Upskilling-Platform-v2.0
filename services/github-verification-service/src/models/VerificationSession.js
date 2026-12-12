import mongoose from "mongoose";

const questionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    question: { type: String, required: true },
    type: { type: String, enum: ["mcq", "short_answer", "coding"], required: true },
    options: { type: [String], default: [] },
    expectedAnswer: { type: String, required: true },
    rubric: { type: String, default: "" },
    referencedFile: { type: String, default: "" }
  },
  { _id: false }
);

const verificationSessionSchema = new mongoose.Schema(
  {
    userId: { type: String, default: null, index: true },
    githubUsername: { type: String, default: "" },
    repositoryFullName: { type: String, required: true, index: true },
    branch: { type: String, default: "main" },
    commitSha: { type: String, required: true },
    topicOrMilestone: { type: String, default: "" },
    source: { type: String, enum: ["webhook", "manual"], default: "manual" },
    verification: {
      passedCodeCheck: { type: Boolean, required: true },
      confidence: { type: Number, min: 0, max: 1 },
      summary: { type: String, default: "" },
      detectedConcepts: { type: [String], default: [] }
    },
    questions: { type: [questionSchema], default: [] },
    userAnswers: { type: [String], default: [] },
    evaluation: {
      passed: { type: Boolean, default: false },
      score: { type: Number, default: 0 },
      feedback: { type: [String], default: [] }
    },
    status: {
      type: String,
      enum: ["CODE_REJECTED", "PENDING_QUIZ", "PASSED", "FAILED"],
      default: "PENDING_QUIZ"
    }
  },
  { timestamps: true }
);

const VerificationSession = mongoose.model("VerificationSession", verificationSessionSchema);

export default VerificationSession;
