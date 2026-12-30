const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const swaggerUi = require("swagger-ui-express");
require("dotenv").config();

const connectDB = require("./config/db");
const swaggerDocument = require("./config/swagger-output.json");
const verifyInternalAuth = require("./shared/middleware/verifyInternalAuth");
const errorHandler = require("./shared/middleware/errorHandler");
const revisionAdaptationRoutes = require("./features/revision-adaptation/routes");
const mentorContentRoutes = require("./features/mentor-content/routes");
const { connectProducer, disconnectProducer } = require("./kafka/producer");
const { startConsumer, stopConsumer } = require("./kafka/consumer");

function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - start}ms)`);
    });
    next();
  });

  app.get("/", (req, res) => {
    res.json({ status: "ok", service: "ai-service" });
  });

  app.get("/health", (req, res) => {
    const mongoReady = mongoose.connection.readyState === 1;
    res.status(mongoReady ? 200 : 503).json({
      status: mongoReady ? "ok" : "degraded",
      service: "ai-service",
      mongodb: mongoReady ? "connected" : "disconnected",
    });
  });

  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument));
  app.use("/api", verifyInternalAuth);

  // Kept mounted at /api/roadmaps to preserve the Spring Boot gateway contract
  app.use("/api/roadmaps", revisionAdaptationRoutes);
  app.use("/api/roadmaps", mentorContentRoutes);

  app.use(errorHandler);

  return app;
}

const app = createApp();

if (require.main === module) {
  const PORT = process.env.PORT || 3000;

  connectDB()
    .then(async () => {
      const server = app.listen(PORT, () => {
        console.log(`Server is running on http://localhost:${PORT}`);
      });

      // Connect Kafka alongside HTTP so a group rebalance never blocks HTTP endpoints
      Promise.all([connectProducer(), startConsumer()]).catch((err) => {
        console.error("[Kafka] Failed to initialize:", err.message);
      });

      const shutdown = async () => {
        console.log("Shutting down gracefully...");
        await stopConsumer();
        await disconnectProducer();
        server.close(() => process.exit(0));
      };

      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
    })
    .catch((err) => {
      console.error("Failed to start server:", err.message);
      process.exit(1);
    });
}

module.exports = { app, createApp };
