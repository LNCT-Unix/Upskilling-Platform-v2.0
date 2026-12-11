import express from "express";
import { startVerification, submitAnswers } from "../controllers/verificationController.js";

const router = express.Router();

router.post("/start", startVerification);
router.post("/:sessionId/submit", submitAnswers);

export default router;
