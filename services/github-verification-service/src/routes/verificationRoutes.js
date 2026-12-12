import express from "express";
import { startVerification, submitAnswers } from "../controllers/verificationController.js";

const router = express.Router();
/**
 * @openapi
 * /api/verify/start:
 *   post:
 *     tags:
 *       - Verification
 *     summary: Start repo verification and generate 3 questions
 *     description: Fetches a public GitHub repo snapshot, validates code relevance with Gemini, creates a VerificationSession in MongoDB, and returns 3 sanitized questions.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/StartVerificationRequest"
 *     responses:
 *       201:
 *         description: Session created (PENDING_QUIZ or CODE_REJECTED)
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
