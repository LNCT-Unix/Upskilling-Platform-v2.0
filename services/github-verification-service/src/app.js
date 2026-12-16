import "dotenv/config";
import express from "express";
import cors from "cors";
import connectDB from "./config/db.js";
import verifyInternalAuth from "./middlewares/verifyInternalAuth.js";
import verificationRoutes from "./routes/verificationRoutes.js";
import swaggerUi from "swagger-ui-express";
import swaggerSpec from "./config/swagger.js";
import { connectProducer, disconnectProducer } from "./kafka/producer.js";
import { startConsumer, stopConsumer } from "./kafka/consumer.js";
const app = express();

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms}ms)`);
  });
  next();
});

app.get("/", (req, res) => {
  res.json({ status: "ok", service: "github-verification-service" });
});

app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get("/api-docs.json", (req, res) => {
  res.json(swaggerSpec);
});

app.use("/api", verifyInternalAuth);
app.use("/api/verify", verificationRoutes);

app.use((err, req, res, next) => {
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

const PORT = process.env.PORT || 3002;
//database conect ->kafka->port
connectDB()
  .then(async () => {
    await connectProducer();
    await startConsumer();

    const server = app.listen(PORT, () => {
      console.log(`Server is running on http://localhost:${PORT}`);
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
