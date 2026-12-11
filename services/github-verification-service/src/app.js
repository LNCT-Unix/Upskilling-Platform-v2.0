import "dotenv/config";
import express from "express";
import cors from "cors";
import connectDB from "./config/db.js";
import verifyInternalAuth from "./middlewares/verifyInternalAuth.js";
import verificationRoutes from "./routes/verificationRoutes.js";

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

app.use("/api", verifyInternalAuth);
app.use("/api/verify", verificationRoutes);

const PORT = process.env.PORT || 4000;

connectDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server is running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Failed to start server:", err.message);
    process.exit(1);
  });
