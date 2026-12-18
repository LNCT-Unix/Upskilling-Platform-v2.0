import express from "express";
import { createExecuteHandler } from "../controllers/executeController.js";

export function createExecuteRoutes(executors) {
  const router = express.Router();
  router.post("/", createExecuteHandler(executors));
  return router;
}

export default createExecuteRoutes();
