# GitHub Verification Service

Microservice for verifying user-submitted public GitHub repositories, generating **3 code-grounded verification questions** using Groq (`openai/gpt-oss-20b`), evaluating user answers, and publishing verification completion events to **Kafka** for the Spring Boot Gateway.

---

## Architecture & Spring Boot Integration Overview

```text
Browser ──HTTP──▶ Spring Boot Gateway
                     │
                     ├─ 1. HTTP POST /api/verify/start (x-internal-secret)
                     │        └─▶ Fetch repo (Octokit) + Groq code check + 3 questions
                     │        └─▶ Save VerificationSession (MongoDB) -> return questions
                     │
                     ├─ 2. HTTP POST /api/verify/:sessionId/submit (x-internal-secret)
                     │        └─▶ Grade answers (Groq) -> update MongoDB (PASSED / FAILED)
                     │        └─▶ Publish Kafka event -> [github.verification.completed]
                     │        └─▶ Return evaluation to Gateway/Browser immediately
                     │
                     └─ 3. Kafka @KafkaListener (topic: github.verification.completed)
                              └─▶ Unlock skill / update milestone status in PostgreSQL
```

---

## Tech Stack

- **Runtime:** Node.js (ES Modules — `"type": "module"` in `package.json`)
- **Framework:** Express 5
- **Database:** MongoDB + Mongoose (`verificationsessions` collection)
- **GitHub API:** `@octokit/rest`
- **LLM:** Groq via `openai` SDK (`https://api.groq.com/openai/v1`, `openai/gpt-oss-20b`)
- **Messaging:** Apache Kafka (`kafkajs`)
- **API Docs:** OpenAPI 3.0 (`swagger-jsdoc` + `swagger-ui-express`)

---

## Project Structure

```text
github-verification-service/
├── src/
│   ├── app.js                               # Express setup, Swagger, /api internal auth, DB + Kafka startup
│   ├── config/
│   │   ├── db.js                            # MongoDB connection
│   │   └── swagger.js                       # OpenAPI 3.0 spec builder (scans src/routes/*.js)
│   ├── controllers/
│   │   └── verificationController.js        # startVerification, submitAnswers + Kafka emit
│   ├── kafka/
│   │   ├── client.js                        # Shared KafkaJS client
│   │   ├── producer.js                      # connectProducer, publishEvent, disconnectProducer
│   │   └── topics.js                        # Topic constants
│   ├── middlewares/
│   │   ├── verifyInternalAuth.js            # Timing-safe x-internal-secret check
│   │   └── verifyGithubWebhook.js           # HMAC-SHA256 signature verification (for future webhooks)
│   ├── models/
│   │   └── VerificationSession.js           # Mongoose schema for sessions, questions & evaluations
│   ├── routes/
│   │   └── verificationRoutes.js            # POST /start, POST /:sessionId/submit (+ @openapi JSDoc)
│   ├── services/
│   │   ├── aiService.js                     # Groq code verification, question gen & answer grading
│   │   └── githubService.js                 # Octokit snapshot fetcher (max 10 files / 20,000 chars)
│   └── utils/
│       └── parseGithubUrl.js                # Parses https://github.com/owner/repo or owner/repo
├── .env.example
└── package.json
```

---

## Environment Variables

Copy `.env.example` to `.env` and fill in your values:

```env
PORT=3002
INTERNAL_API_KEY=your_shared_internal_secret
GITHUB_WEBHOOK_SECRET=your_github_webhook_secret
MONGODB_URI=mongodb://localhost:27017/upskilling_github_verification
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-20b
GROQ_EVAL_MODEL=openai/gpt-oss-20b
GROQ_BASE_URL=https://api.groq.com/openai/v1
GITHUB_TOKEN=
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=github-verification-service
KAFKAJS_NO_PARTITIONER_WARNING=1
```

---

## Running Locally

```bash
# 1. Start Kafka + Redis from the repository root
docker compose up -d

# 2. Start github-verification-service
cd services/github-verification-service
npm install
npm run dev
```

- **Health Check:** `GET http://localhost:3002/` → `{ "status": "ok", "service": "github-verification-service" }`
- **Swagger UI:** `http://localhost:3002/api-docs`
- **Raw OpenAPI JSON:** `http://localhost:3002/api-docs.json`

---

## HTTP API Contract (Spring Boot → Verification Service)

All `/api/verify/*` routes require the internal auth header checked by `verifyInternalAuth.js` (always inject `userId` on the Spring Boot side from the authenticated JWT—never trust a `userId` from the browser):

```http
x-internal-secret: <INTERNAL_API_KEY>
Content-Type: application/json
```

### 1. Start Verification & Generate 3 Questions
`POST /api/verify/start`

**Request Body:**
```json
{
  "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
  "repoUrl": "https://github.com/developit/mitt",
  "topicOrMilestone": "TypeScript event emitter"
}
```
- `userId` and `repoUrl` are **required**.
- `topicOrMilestone` is optional (recommended for better relevance checks).

**Response (`201 Created`):**
```json
{
  "success": true,
  "sessionId": "67a1b2c3d4e5f67890123456",
  "status": "PENDING_QUIZ",
  "verification": {
    "passedCodeCheck": true,
    "confidence": 0.92,
    "summary": "Repository implements typed event emitter handlers.",
    "detectedConcepts": ["TypeScript", "EventEmitter", "Generics"]
  },
  "questions": [
    {
      "id": "q1",
      "question": "In src/index.ts, what happens when...",
      "type": "mcq",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "referencedFile": "src/index.ts"
    }
  ]
}
```
- If code verification fails (`passedCodeCheck: false`), `status` is `"CODE_REJECTED"` and `questions` is `[]`.
- `expectedAnswer` and `rubric` are stripped and stored only in MongoDB.

**Error Codes:** `400` (missing/invalid input or no readable code files), `401` (invalid `x-internal-secret`), `500`/`502`.

---

### 2. Submit & Evaluate User Answers
`POST /api/verify/:sessionId/submit`

**Request Body:**
```json
{
  "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
  "userAnswers": [
    "Answer to question 1",
    "Answer to question 2",
    "Answer to question 3"
  ]
}
```
- `userId` is **required** and must match the session owner (`403 Forbidden` otherwise).
- `userAnswers` must match `session.questions.length` (`3`), and session must be in `PENDING_QUIZ` (`400 Bad Request` otherwise).

**Response (`200 OK`):**
```json
{
  "success": true,
  "sessionId": "67a1b2c3d4e5f67890123456",
  "status": "PASSED",
  "evaluation": {
    "passed": true,
    "score": 85,
    "feedback": [
      "Correct explanation for q1.",
      "Correct explanation for q2.",
      "Good summary for q3."
    ]
  }
}
```

### Session Status Lifecycle (`VerificationSession.js`)
- `CODE_REJECTED`: Repository code did not pass the initial relevance check.
- `PENDING_QUIZ`: 3 questions generated; awaiting user answers.
- `PASSED`: User answers evaluated and passed.
- `FAILED`: User answers evaluated and did not pass.

---

## Kafka Event Contract (Verification Service → Spring Boot)

Whenever `POST /api/verify/:sessionId/submit` saves an evaluation (`PASSED` or `FAILED`), `github-verification-service` publishes a domain event to Kafka.

| Setting | Value |
| :--- | :--- |
| **Topic** | `github.verification.completed` |
| **Kafka Message Key** | `userId` (preserves per-user ordering across partitions) |
| **Payload Format** | JSON string (envelope below) |
| **Correlation ID** | `sessionId` (MongoDB `VerificationSession._id`) |

### Event Payload Schema
```json
{
  "eventId": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  "eventType": "github.verification.completed",
  "version": 1,
  "occurredAt": "2026-12-16T06:20:00.000Z",
  "correlationId": "67a1b2c3d4e5f67890123456",
  "payload": {
    "sessionId": "67a1b2c3d4e5f67890123456",
    "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
    "repositoryFullName": "developit/mitt",
    "branch": "main",
    "commitSha": "abc1234def5678...",
    "topicOrMilestone": "TypeScript event emitter",
    "status": "PASSED",
    "evaluation": {
      "passed": true,
      "score": 85,
      "feedback": ["..."]
    }
  }
}
```

### Spring Boot (`gateway`) Integration Notes
1. **Kafka Config (`application.properties`):**
   ```properties
   spring.kafka.bootstrap-servers=${KAFKA_BOOTSTRAP_SERVERS:localhost:9092}
   spring.kafka.consumer.group-id=gateway-group
   spring.kafka.consumer.auto-offset-reset=earliest
   spring.kafka.consumer.key-deserializer=org.apache.kafka.common.serialization.StringDeserializer
   spring.kafka.consumer.value-deserializer=org.apache.kafka.common.serialization.StringDeserializer
   ```
2. **Consume with `@KafkaListener`:**
   Use `StringDeserializer` + Jackson `ObjectMapper` (avoids Spring `__TypeId__` header mismatches with Node.js):
   ```java
   @KafkaListener(topics = "github.verification.completed", groupId = "gateway-group")
   public void onGithubVerificationCompleted(String rawMessage) {
       // 1. Parse envelope JSON -> extract payload (sessionId, userId, status, evaluation)
       // 2. Make handler idempotent by sessionId / eventId before updating PostgreSQL
       // 3. If status == "PASSED", mark milestone/repo verified or unlock skill in PostgreSQL
   }
   ```
3. **Resilience:** `github-verification-service` saves to MongoDB *before* publishing to Kafka. If Kafka is momentarily unreachable, the HTTP response still returns `200 OK` and logs the Kafka publish error.
