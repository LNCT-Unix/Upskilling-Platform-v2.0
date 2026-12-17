const express = require("express");
const cors = require("cors");
require("dotenv").config();
const verifyInternalAuth = require("./middlewares/verifyInternalAuth.js");
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require('./config/swagger-output.json');




const { connectProducer, disconnectProducer } = require("./kafka/producer.js");
const { startConsumer, stopConsumer } = require("./kafka/consumer.js");

const app = express();

const roadmapRoutes = require("./routes/roadmapRoutes.js");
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

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

app.use("/api", verifyInternalAuth);

app.get("/", (req, res) => {
    res.send("Hello World");
});

app.use("/api/roadmaps", roadmapRoutes);


const connectDB = require("./config/db.js");
const PORT = process.env.PORT || 3000;

//connect kafka 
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



