import express from "express";
import { pathToFileURL } from "node:url";
import verifyInternalAuth from "./middlewares/verifyInternalAuth.js";
import { createExecuteRoutes } from "./routes/executeRoutes.js";
import { pingDocker } from "./services/java.executor.js";

/**
 * Create the Express application.
 * Dependencies can be injected for isolated HTTP tests.
 */
export function createApp({ executors, checkDocker = pingDocker } = {}) {
  const app = express();

  app.use(express.json({ limit: "256kb" }));

  app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      const ms = Date.now() - start;
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms}ms)`);
    });
    next();
  });

  app.get("/", (_req, res) => {
    res.json({ status: "ok", service: "code-execution-engine" });
  });

  app.get("/health", async (_req, res) => {
    try {
      await checkDocker();
      return res.json({ status: "ok", service: "code-execution-engine", docker: "connected" });
    } catch (error) {
      return res.status(503).json({
        status: "degraded",
        service: "code-execution-engine",
        docker: "disconnected",
        message: error instanceof Error ? error.message : "Docker unavailable"
      });
    }
  });

  app.use("/api", verifyInternalAuth);
  app.use("/api/execute", createExecuteRoutes(executors));

  app.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({
        success: false,
        message: "Invalid JSON body (escape newlines as \\n inside strings)"
      });
    }
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || "Internal server error"
    });
  });

  return app;
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  const app = createApp();
  const PORT = process.env.PORT || 3003;

  const server = app.listen(PORT, () => {
    console.log(`code-execution-engine listening on http://localhost:${PORT}`);
  });

  const shutdown = () => {
    console.log("Shutting down gracefully...");
    server.close(() => process.exit(0));
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
