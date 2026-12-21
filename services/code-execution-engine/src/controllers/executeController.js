import { executeRequestSchema } from "../types/execution.schema.js";
import { executeJava } from "../services/java.executor.js";

const DEFAULT_EXECUTORS = {
  java: executeJava
};

/**
 * Create an Express handler for POST /api/execute.
 * Accepts optional executor overrides for unit testing.
 * @param {Record<string, (sourceCode: string, stdin?: string) => Promise<object>>} [executors]
 */
export function createExecuteHandler(executors = DEFAULT_EXECUTORS) {
  return async function executeCode(req, res) {
    const parsed = executeRequestSchema.safeParse(req.body ?? {});

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid execution request",
        errors: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message
        }))
      });
    }

    const { language, sourceCode, stdin } = parsed.data;
    const executor = executors[language];

    if (!executor) {
      return res.status(400).json({
        success: false,
        message: `Unsupported language: ${language}`
      });
    }

    try {
      const result = await executor(sourceCode, stdin);
      return res.status(200).json({
        success: true,
        language,
        ...result
      });
    } catch (error) {
      console.error("Execution controller error:", error);
      return res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : "Internal execution error"
      });
    }
  };
}
