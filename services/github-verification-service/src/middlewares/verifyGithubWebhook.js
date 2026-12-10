import crypto from "crypto";

function verifyGithubWebhook(req, res, next) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  const signature = req.headers["x-hub-signature-256"];

  if (!secret) {
    return res.status(500).json({ success: false, message: "GITHUB_WEBHOOK_SECRET missing" });
  }
  if (typeof signature !== "string" || !Buffer.isBuffer(req.body)) {
    return res.status(401).json({ success: false, message: "Invalid webhook signature" });
  }

  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(req.body).digest("hex");
  const expectedBuf = Buffer.from(expected);
  const sigBuf = Buffer.from(signature);

  if (expectedBuf.length !== sigBuf.length || !crypto.timingSafeEqual(expectedBuf, sigBuf)) {
    return res.status(401).json({ success: false, message: "Signature mismatch" });
  }

  req.webhookPayload = JSON.parse(req.body.toString("utf8"));
  next();
}

export default verifyGithubWebhook;