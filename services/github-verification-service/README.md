# GitHub Verification Service

Microservice for verifying user-submitted public GitHub repositories (whole repo, specific folder, or single file), generating **3 code-grounded verification questions** using Groq (`openai/gpt-oss-20b`), evaluating learner answers (up to **3 attempts per session**), and integrating with the **Spring Boot Gateway (`gateway`)** over **HTTP (`x-internal-secret`)** and **Apache Kafka**.

---

## Architecture & Spring Boot Integration Overview

```text
Browser ──HTTP (JWT)──▶ Spring Boot Gateway (:8080)
                           │
                           ├─ Option A (Async Kafka - Supported by this service, planned in Gateway):
                           │    ├─ 1. Produce ──▶ [github.verification.requested]
                           │    │        └─▶ Fetch repo/folder/file (Octokit) + Groq code check + 3 questions
                           │    │        └─▶ Save VerificationSession (MongoDB)
                           │    │        └─▶ Emit flat JSON ──▶ [github.verification.questions.generated]
                           │    │
                           │    └─ 2. Produce ──▶ [github.verification.submission.requested]
                           │             └─▶ Grade answers (Groq, up to 3 attempts) + update MongoDB
                           │             └─▶ Emit flat JSON ──▶ [github.verification.completed]
                           │
                           ├─ Option B (Sync HTTP with x-internal-secret — Currently wired in Gateway):
                           │    ├─ POST /api/verify/start
                           │    ├─ GET  /api/verify/by-request/:requestId?userId=...
                           │    ├─ GET  /api/verify/:sessionId?userId=...
                           │    └─ POST /api/verify/:sessionId/submit  (also emits github.verification.completed on terminal PASSED/FAILED)
                           │
                           └─ Gateway @KafkaListener (GitHubVerificationKafkaConsumer):
                                └─ [github.verification.completed] ──▶ Update status store & set skill MASTERED in PostgreSQL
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
│   ├── app.js                               # Express setup, Swagger, /api internal auth, DB + Kafka startup/shutdown
│   ├── config/
│   │   ├── db.js                            # MongoDB connection
│   │   └── swagger.js                       # OpenAPI 3.0 spec builder (scans src/routes/*.js)
│   ├── controllers/
│   │   └── verificationController.js        # startVerification, getVerificationByRequest/ById, submitAnswers
│   ├── kafka/
│   │   ├── client.js                        # Shared KafkaJS client + ensureTopicsExist()
│   │   ├── consumer.js                      # Consumes verification.requested & submission.requested + DLT
│   │   ├── producer.js                      # connectProducer, publishRaw, publishEvent, disconnectProducer
│   │   └── topics.js                        # Topic constants
│   ├── middlewares/
│   │   ├── verifyInternalAuth.js            # Timing-safe x-internal-secret check
│   │   └── verifyGithubWebhook.js           # HMAC-SHA256 signature verification (for future webhooks)
│   ├── models/
│   │   └── VerificationSession.js           # Mongoose schema for sessions, questions, attempts & evaluations
│   ├── routes/
│   │   └── verificationRoutes.js            # POST /start, GET /by-request/:requestId, GET /:sessionId, POST /:sessionId/submit
│   ├── services/
│   │   ├── aiService.js                     # Groq code verification, question gen & answer grading
│   │   ├── githubService.js                 # Octokit fetcher (supports repo, folder, or single file; max 10 files / 20,000 chars)
│   │   └── verificationService.js           # Idempotent session creation, 3-attempt evaluation & event builder
│   └── utils/
│       └── parseGithubUrl.js                # Parses repo owner/repo and optional /tree/<branch>/<path> or /blob/<branch>/<path>
├── test/
│   ├── github.targetPath.test.js            # URL parsing, path normalization & folder/file matching tests
│   ├── kafka.consumer.test.js               # Unit tests for request & submission consumers + DLT
│   ├── kafka.live.test.js                   # Live Docker Kafka round-trip test
│   └── verification.attempts.test.js        # Unit tests for 3-attempt lifecycle & submissionId idempotency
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
KAFKA_GROUP_ID=github-verification-group
KAFKAJS_NO_PARTITIONER_WARNING=1
```

> **Important:** `INTERNAL_API_KEY` must match the secret Spring Boot sends in the `x-internal-secret` HTTP header.

---

## Running Locally & Testing

```bash
# 1. Start Kafka + Redis + Kafka UI from the repository root
docker compose up -d

# 2. Start github-verification-service
cd services/github-verification-service
npm install
npm run dev

# 3. Run unit & live Kafka tests
npm test
```

- **Health Check:** `GET http://localhost:3002/` → `{ "status": "ok", "service": "github-verification-service" }`
- **Swagger UI:** `http://localhost:3002/api-docs`
- **Raw OpenAPI JSON:** `http://localhost:3002/api-docs.json`
- **Kafka UI:** `http://localhost:8085`

---

## HTTP API Contract (Spring Boot → Verification Service)

All `/api/verify/*` routes require the internal auth header checked by `verifyInternalAuth.js` (**always inject `userId` on the Spring Boot side from the authenticated JWT—never trust a `userId` from the browser**):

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
  "branch": "main",
  "targetPath": "src",
  "topicOrMilestone": "TypeScript event emitter",
  "requestId": "req-gh-001",
  "skillId": "44556677-8899-0011-2233-445566778899",
  "skillSlug": "typescript-event-emitter"
}
```
- **Required:** `userId`, `repoUrl` (accepts `https://github.com/owner/repo`, `owner/repo`, `/tree/<branch>/<folder>`, or `/blob/<branch>/<file>`).
- **Optional:**
  - `targetPath` (aliases: `folderPath`, `filePath`): restricts the scan to a single file or folder (overrides any path parsed from `repoUrl`).
  - `branch`: overrides the branch parsed from `repoUrl` or the repo default branch (pass explicitly if a branch name contains `/`, e.g. `feature/auth`).
  - `topicOrMilestone`: recommended for relevance checking.
  - `requestId`: idempotency key; duplicate `(userId, requestId)` returns `200 OK` with the existing session.
  - `skillId`, `skillSlug`: metadata echoed back in Kafka events.

**Response (`201 Created`, or `200 OK` on duplicate `requestId`):**
```json
{
  "success": true,
  "sessionId": "67a1b2c3d4e5f67890123456",
  "requestId": "req-gh-001",
  "targetPath": "src",
  "status": "PENDING_QUIZ",
  "attemptsUsed": 0,
  "maxAttempts": 3,
  "attemptsRemaining": 3,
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
- If code verification fails (`passedCodeCheck: false`), `status` is `"CODE_REJECTED"`, `attemptsRemaining` is `0`, and `questions` is `[]`.
- `expectedAnswer` and `rubric` are stripped and stored only in MongoDB.

**Error Codes:** `400` (invalid input/URL/path traversal/no readable code files), `401` (invalid `x-internal-secret`), `404` (`targetPath` not found in repo), `500`/`502`.

---

### 2. Fetch Session by `requestId` or `sessionId`
Use these endpoints when starting verification asynchronously over Kafka (or reloading an in-progress session):
- `GET /api/verify/by-request/:requestId?userId=<uuid>` (or `x-user-id: <uuid>`)
- `GET /api/verify/:sessionId?userId=<uuid>` (or `x-user-id: <uuid>`)

**Response (`200 OK`):** Same shape as `/start` plus `evaluation` (`{ passed, score, feedback }`).
**Error Codes:** `400` (missing `userId` or invalid `sessionId`), `401`, `403` (session belongs to another user), `404`.

---

### 3. Submit & Evaluate User Answers (Up to 3 Attempts)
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
- `userAnswers` must match `session.questions.length` (`3`), and `session.status` must be `"PENDING_QUIZ"` (`400 Bad Request` otherwise).
- **3-Attempt Lifecycle:**
  - Passing (`evaluation.passed == true`) on attempt 1, 2, or 3 sets `status = "PASSED"`.
  - Failing on attempt 1 or 2 keeps `status = "PENDING_QUIZ"` so the learner can retry (`attemptsRemaining` becomes `2` then `1`).
  - Failing on attempt 3 sets `status = "FAILED"` (`attemptsRemaining: 0`), blocking further submissions on this session.

**Response (`200 OK`):**
```json
{
  "success": true,
  "sessionId": "67a1b2c3d4e5f67890123456",
  "status": "PASSED",
  "passed": true,
  "attemptsUsed": 1,
  "maxAttempts": 3,
  "attemptsRemaining": 2,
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
- **Kafka emit from HTTP `/submit`:** Publishes to `github.verification.completed` only when the session reaches a terminal state (`PASSED` or `FAILED`).

### Session Status Lifecycle (`VerificationSession.js`)
- `CODE_REJECTED`: Repository/path code did not pass the initial relevance check.
- `PENDING_QUIZ`: 3 questions generated; awaiting user answers (`attemptsUsed < 3`).
- `PASSED`: User answers evaluated and passed (on attempt 1, 2, or 3).
- `FAILED`: User exhausted all 3 attempts without passing.

---

## Kafka Event Contract (Verification Service ↔ Spring Boot)

### Topics
All topics are auto-created on startup by `github-verification-service` (3 partitions, replication factor 1), and should also be declared in Gateway's `KafkaTopicConfig`.

| Topic | Producer | Consumer | Key | Payload Format |
| :--- | :--- | :--- | :--- | :--- |
| `github.verification.requested` | Spring Boot `gateway` | `github-verification-service` (`github-verification-group`) | `userId` | Flat JSON or envelope |
| `github.verification.requested.dlt` | `github-verification-service` | Dead-letter monitor | `userId` / `"invalid-json"` / `"unknown"` | Envelope (`dlq.*`) |
| `github.verification.questions.generated` | `github-verification-service` | Spring Boot `gateway` (`gateway-group`) | `userId` | Flat JSON (`PENDING_QUIZ`, `CODE_REJECTED`, or `FAILED`) |
| `github.verification.submission.requested` | Spring Boot `gateway` | `github-verification-service` (`github-verification-group`) | `userId` | Flat JSON or envelope |
| `github.verification.submission.requested.dlt` | `github-verification-service` | Dead-letter monitor | `userId` / `"invalid-json"` / `"unknown"` | Envelope (`dlq.*`) |
| `github.verification.completed` | `github-verification-service` | Spring Boot `gateway` (`gateway-group`) | `userId` | Flat JSON (`PENDING_QUIZ`, `PASSED`, or `FAILED`) |

> **Partition Ordering:** Always use `userId` as the Kafka message key so all events for a learner stay ordered per partition.

---

### 1. Request Verification (`github.verification.requested`)
Send flat JSON (no `__TypeId__` Java type headers):
```json
{
  "requestId": "req-gh-001",
  "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
  "repoUrl": "https://github.com/developit/mitt",
  "branch": "main",
  "targetPath": "src",
  "topicOrMilestone": "TypeScript event emitter",
  "skillId": "44556677-8899-0011-2233-445566778899",
  "skillSlug": "typescript-event-emitter"
}
```
- **Idempotency:** Deduplicated by `(userId, requestId)` in MongoDB.

### 2. Consume Questions (`github.verification.questions.generated`)
Emitted as flat JSON after repo check & question generation (or failure):
```json
{
  "requestId": "req-gh-001",
  "sessionId": "67a1b2c3d4e5f67890123456",
  "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
  "skillId": "44556677-8899-0011-2233-445566778899",
  "skillSlug": "typescript-event-emitter",
  "repositoryFullName": "developit/mitt",
  "branch": "main",
  "commitSha": "abc1234def5678...",
  "targetPath": "src",
  "topicOrMilestone": "TypeScript event emitter",
  "status": "PENDING_QUIZ",
  "attemptsUsed": 0,
  "maxAttempts": 3,
  "attemptsRemaining": 3,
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
  ],
  "errorMessage": null
}
```

### 3. Submit Answers via Kafka (`github.verification.submission.requested`)
```json
{
  "submissionId": "sub-gh-001",
  "sessionId": "67a1b2c3d4e5f67890123456",
  "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
  "userAnswers": [
    "Answer 1",
    "Answer 2",
    "Answer 3"
  ]
}
```
- **Idempotency:** Deduplicated by `submissionId` inside `session.attempts[]` so Kafka retries never consume an extra attempt.

### 4. Consume Evaluation Result (`github.verification.completed`)
When triggered via Kafka (`github.verification.submission.requested`), emitted after **every** evaluated attempt (with `status`: `"PENDING_QUIZ"`, `"PASSED"`, or `"FAILED"`). When triggered via HTTP `POST /submit`, emitted on terminal states (`"PASSED"` or `"FAILED"`):
```json
{
  "requestId": "req-gh-001",
  "submissionId": "sub-gh-001",
  "sessionId": "67a1b2c3d4e5f67890123456",
  "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
  "skillId": "44556677-8899-0011-2233-445566778899",
  "skillSlug": "typescript-event-emitter",
  "repositoryFullName": "developit/mitt",
  "branch": "main",
  "commitSha": "abc1234def5678...",
  "targetPath": "src",
  "topicOrMilestone": "TypeScript event emitter",
  "status": "PASSED",
  "passed": true,
  "attemptsUsed": 1,
  "maxAttempts": 3,
  "attemptsRemaining": 2,
  "evaluation": {
    "passed": true,
    "score": 85,
    "feedback": ["..."]
  },
  "errorMessage": null
}
```
*(Note: `submissionId` and `passed` are included on Kafka-triggered evaluations; HTTP-triggered terminal events omit `submissionId` and `passed`—check `event.evaluation().passed()` or `"PASSED".equals(event.status())`.)*

---

## Spring Boot (`gateway`) Wiring Guide

> **Current Gateway Wiring (`gateway/`):** Gateway currently invokes `POST /api/verify/start` and `POST /api/verify/:sessionId/submit` over sync HTTP (`GitHubVerificationClient`) and consumes `github.verification.completed` via `GitHubVerificationKafkaConsumer` (using the dedicated `githubVerificationKafkaListenerContainerFactory` in `GitHubVerificationKafkaConfig.java` so `StringDeserializer` handles flat Node.js JSON without disturbing `RoadmapKafkaConsumer`). The reference snippets below show both the active wiring and the optional full-async Kafka flow.

### 1. Configuration (`application.properties` & `.env`)
```properties
# GitHub Verification Service (Node.js)
github.verification.service.base-url=${GITHUB_VERIFICATION_SERVICE_BASE_URL:http://localhost:3002}
github.verification.service.internal-secret=${GITHUB_VERIFICATION_SERVICE_INTERNAL_SECRET:${INTERNAL_API_KEY:my-super-secret-internal-key}}

# Kafka (shared with revision-roadmap-service)
spring.kafka.bootstrap-servers=${KAFKA_BOOTSTRAP_SERVERS:localhost:9092}
spring.kafka.consumer.group-id=gateway-group
spring.kafka.consumer.auto-offset-reset=earliest
```

### 2. Declare Topics in `KafkaTopicConfig.java`
Add these topic constants and `NewTopic` beans alongside `TOPIC_ROADMAP_REVISION_*`:
```java
public static final String TOPIC_GITHUB_VERIFICATION_REQUESTED = "github.verification.requested";
public static final String TOPIC_GITHUB_VERIFICATION_REQUESTED_DLT = "github.verification.requested.dlt";
public static final String TOPIC_GITHUB_VERIFICATION_QUESTIONS_GENERATED = "github.verification.questions.generated";
public static final String TOPIC_GITHUB_VERIFICATION_SUBMISSION_REQUESTED = "github.verification.submission.requested";
public static final String TOPIC_GITHUB_VERIFICATION_SUBMISSION_REQUESTED_DLT = "github.verification.submission.requested.dlt";
public static final String TOPIC_GITHUB_VERIFICATION_COMPLETED = "github.verification.completed";

@Bean
public NewTopic githubVerificationRequestedTopic() {
    return TopicBuilder.name(TOPIC_GITHUB_VERIFICATION_REQUESTED).partitions(3).replicas(1).build();
}

@Bean
public NewTopic githubVerificationQuestionsGeneratedTopic() {
    return TopicBuilder.name(TOPIC_GITHUB_VERIFICATION_QUESTIONS_GENERATED).partitions(3).replicas(1).build();
}

@Bean
public NewTopic githubVerificationSubmissionRequestedTopic() {
    return TopicBuilder.name(TOPIC_GITHUB_VERIFICATION_SUBMISSION_REQUESTED).partitions(3).replicas(1).build();
}

@Bean
public NewTopic githubVerificationCompletedTopic() {
    return TopicBuilder.name(TOPIC_GITHUB_VERIFICATION_COMPLETED).partitions(3).replicas(1).build();
}
```

### 3. Java DTOs (`dto/githubverification/`)
Use plain records/classes (Jackson deserializes the flat JSON directly):
```java
public record GithubVerificationRequestPayload(
        String requestId,
        String userId,
        String repoUrl,
        String branch,
        String targetPath,
        String topicOrMilestone,
        String skillId,
        String skillSlug
) {}

public record GithubVerificationQuestionDTO(
        String id,
        String question,
        String type,
        List<String> options,
        String referencedFile
) {}

public record GithubCodeVerificationDTO(
        boolean passedCodeCheck,
        double confidence,
        String summary,
        List<String> detectedConcepts
) {}

public record GithubQuestionsGeneratedEvent(
        String requestId,
        String sessionId,
        String userId,
        String skillId,
        String skillSlug,
        String repositoryFullName,
        String branch,
        String commitSha,
        String targetPath,
        String topicOrMilestone,
        String status,
        int attemptsUsed,
        int maxAttempts,
        int attemptsRemaining,
        GithubCodeVerificationDTO verification,
        List<GithubVerificationQuestionDTO> questions,
        String errorMessage
) {}

public record GithubSubmissionRequestPayload(
        String submissionId,
        String sessionId,
        String userId,
        List<String> userAnswers
) {}

public record GithubEvaluationDTO(
        boolean passed,
        int score,
        List<String> feedback
) {}

public record GithubVerificationCompletedEvent(
        String requestId,
        String submissionId,
        String sessionId,
        String userId,
        String skillId,
        String skillSlug,
        String repositoryFullName,
        String branch,
        String commitSha,
        String targetPath,
        String topicOrMilestone,
        String status,
        Boolean passed,
        int attemptsUsed,
        int maxAttempts,
        int attemptsRemaining,
        GithubEvaluationDTO evaluation,
        String errorMessage
) {}
```

### 4. Kafka Producer & Listeners (`services/githubverification/`)
```java
// Producer (send with key = userId for per-user ordering, and no __TypeId__ header)
kafkaTemplate.send(KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_REQUESTED, payload.userId(), payload);
kafkaTemplate.send(KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_SUBMISSION_REQUESTED, payload.userId(), payload);

// Listeners
@KafkaListener(
        topics = KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_QUESTIONS_GENERATED,
        groupId = "${spring.kafka.consumer.group-id:gateway-group}"
)
public void onQuestionsGenerated(GithubQuestionsGeneratedEvent event) {
    // Store sessionId, status (PENDING_QUIZ / CODE_REJECTED / FAILED), attemptsRemaining & questions by requestId
}

@KafkaListener(
        topics = KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_COMPLETED,
        groupId = "${spring.kafka.consumer.group-id:gateway-group}"
)
public void onVerificationCompleted(GithubVerificationCompletedEvent event) {
    // 1. Update status store by submissionId / sessionId (PENDING_QUIZ / PASSED / FAILED, score, feedback, attemptsRemaining)
    // 2. If "PASSED".equalsIgnoreCase(event.status()) -> idempotently unlock/update skill mastery in PostgreSQL
}
```
> **Type Headers Note:** Ensure `KafkaTemplate` does not emit `__TypeId__` headers (`spring.json.add.type.headers=false` or `StringSerializer` + `ObjectMapper`), and that consumer deserialization ignores `__TypeId__` headers (matching `RevisionRoadmapsKafkaIntegrationTest`).

### 5. HTTP Client (`RestClient` with `x-internal-secret`)
Use the same `JdkClientHttpRequestFactory` (`connectTimeout: 10s`, `readTimeout: 90s` for Groq calls) as `RevisionRoadmapsClient`:
```java
RestClient.builder()
        .baseUrl(baseUrl) // http://localhost:3002
        .requestFactory(requestFactory)
        .defaultHeader("x-internal-secret", internalSecret)
        .defaultHeader("Content-Type", MediaType.APPLICATION_JSON_VALUE)
        .build();
```
- **Sync start:** `POST /api/verify/start`
- **Poll/fetch session:** `GET /api/verify/by-request/{requestId}?userId={userId}` or `GET /api/verify/{sessionId}?userId={userId}`
- **Sync submit:** `POST /api/verify/{sessionId}/submit`

### 6. Resilience & Security Checklist
1. **Always inject `userId` on the Spring Boot side** from `Authentication` / JWT—never accept `userId` from browser request bodies.
2. **Make `@KafkaListener` handlers idempotent** by `sessionId` / `submissionId` / `requestId` before mutating PostgreSQL.
3. **MongoDB before Kafka:** `github-verification-service` saves to MongoDB *before* publishing to Kafka. If Kafka briefly blips during HTTP `/submit`, `/submit` still returns `200 OK` and logs the publish error; Gateway can fall back to `GET /api/verify/{sessionId}?userId=...`.
