import express from "express";
import {
  startVerification,
  getVerificationByRequest,
  getVerificationById,
  submitAnswers
} from "../controllers/verificationController.js";

const router = express.Router();
/**
 * @openapi
 * /api/verify/start:
 *   post:
 *     tags:
 *       - Verification
 *     summary: Start repo verification and generate 3 questions
 *     description: Fetches a public GitHub repo snapshot, validates code relevance with Groq, creates a VerificationSession in MongoDB, and returns 3 sanitized questions.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/StartVerificationRequest"
 *     responses:
 *       201:
 *         description: Session created (PENDING_QUIZ or CODE_REJECTED)
 *       200:
 *         description: Existing session returned for duplicate requestId
 *       400:
 *         description: Missing/invalid input or no readable code files found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *       401:
 *         description: Invalid or missing x-internal-secret header
 */

router.post("/start", startVerification);

/**
 * @openapi
 * /api/verify/by-request/{requestId}:
 *   get:
 *     tags:
 *       - Verification
 *     summary: Fetch verification session and sanitized questions by requestId
 *     parameters:
 *       - in: path
 *         name: requestId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Session found
 *       400:
 *         description: userId is required
 *       401:
 *         description: Invalid or missing x-internal-secret header
 *       404:
 *         description: Verification session not found
 */
router.get("/by-request/:requestId", getVerificationByRequest);

/**
 * @openapi
 * /api/verify/{sessionId}:
 *   get:
 *     tags:
 *       - Verification
 *     summary: Fetch verification session and sanitized questions by sessionId
 *     parameters:
 *       - in: path
 *         name: sessionId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Session found
 *       400:
 *         description: userId is required or invalid sessionId
 *       401:
 *         description: Invalid or missing x-internal-secret header
 *       403:
 *         description: Session does not belong to userId
 *       404:
 *         description: Verification session not found
 */
router.get("/:sessionId", getVerificationById);

/**
 * @openapi
 * /api/verify/{sessionId}/submit:
 *   post:
 *     tags:
 *       - Verification
 *     summary: Submit answers for an active verification session
 *     parameters:
 *       - in: path
 *         name: sessionId
 *         required: true
 *         schema:
 *           type: string
 *         description: MongoDB VerificationSession ID returned by /start
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/SubmitAnswersRequest"
 *     responses:
 *       200:
 *         description: Answers evaluated (PASSED or FAILED)
 *       400:
 *         description: Invalid userAnswers or session is not in PENDING_QUIZ status
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *       401:
 *         description: Invalid or missing x-internal-secret header
 *       403:
 *         description: Session does not belong to userId
 *       404:
 *         description: Verification session not found
 */
router.post("/:sessionId/submit", submitAnswers);

export default router;
