# GitHub Verification Service

Microservice for verifying user-submitted public GitHub repositories, generating **3 code-grounded verification questions** using  LLM, and evaluating the user's submitted answers.

---

## High-Level Flow

```text
Spring Boot Backend
  │
  ├─► 1. POST /api/verify/start (repoUrl, topicOrMilestone, userId)
  │       ├── Parse GitHub URL & fetch public repo snapshot (Octokit)
  │       ├── Validate code relevance & generate 3 questions (Gemini LLM)
  │       ├── Save VerificationSession in MongoDB
  │       └── Return sessionId, status, verification summary, & 3 sanitized questions
  │
  └─► 2. POST /api/verify/:sessionId/submit (userAnswers[3])
          ├── Load VerificationSession from MongoDB
          ├── Grade user answers against expected answers & rubrics (Gemini LLM)
          ├── Update session status (PASSED / FAILED) in MongoDB
          └── Return evaluation (passed, score, feedback)
```

---

## Tech Stack

- **Runtime:** Node.js (ES Modules — `"type": "module"` in `package.json`, always use `import`/`export` with `.js` extensions on relative imports)
- **Framework:** Express 5
- **Database:** MongoDB + Mongoose
- **GitHub API:** `@octokit/rest`
- **LLM:** 

---

## Project Structure & Current Status

### Already Implemented
| File | Responsibility |
| --- | --- |
| `src/config/db.js` | Connects to MongoDB using `MONGODB_URI`. |
| `src/models/VerificationSession.js` | Mongoose schema for sessions, questions, answers, and evaluation. |
| `src/middlewares/verifyInternalAuth.js` | Validates `x-internal-secret` header against `INTERNAL_API_KEY`. |
| `src/middlewares/verifyGithubWebhook.js` | Signature verification middleware (for future GitHub push webhooks). |
| `src/utils/parseGithubUrl.js` | Parses `https://github.com/owner/repo` or `owner/repo` into `{ owner, repo }`. |
| `src/services/githubService.js` | `fetchRepoSnapshot` (scans repo tree, ignores `node_modules`/lockfiles/assets, caps at 10 files & 20,000 chars) and `fetchCommitDiff`. |

### Remaining Work (To Be Implemented)
1. **`src/services/githubService.js`** — Add a wrapper `fetchPublicRepoForVerification({ repoUrl, branch, token })` that uses `parseGithubUrl`, resolves `default_branch` (`octokit.rest.repos.get`), fetches `commitSha` (`octokit.rest.repos.getBranch`), and calls `fetchRepoSnapshot`.
2. **`src/services/aiService.js`** — Implement Gemini calls with Structured Outputs (`responseMimeType: "application/json"` + `responseJsonSchema`):
   - `verifyRepoAndGenerateQuestions({ files, topicOrMilestone, repositoryFullName })`
   - `evaluateAnswers({ questions, userAnswers })`
3. **`src/controllers/verificationController.js`** — Implement `startVerification` and `submitAnswers`.
4. **`src/routes/verificationRoutes.js`** — Define `POST /start` and `POST /:sessionId/submit`.
5. **`src/app.js`** — Initialize `dotenv/config`, `cors()`, `express.json()`, mount `verifyInternalAuth` on `/api`, mount `/api/verify`, and start the server after `connectDB()`.

---

## Environment Variables (`.env`)

Create/update `services/github-verification-service/.env`:

```env
PORT=4000
MONGODB_URI=mongodb://localhost:27017/upskilling_github_verification
INTERNAL_API_KEY=your_shared_internal_secret
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3-flash-preview

# Optional: increases GitHub API rate limit from 60/hr to 5,000/hr
GITHUB_TOKEN=

# Optional (for future webhook support)
GITHUB_WEBHOOK_SECRET=
```

---

## API Contract (Spring Boot <-> Verification Service)

All `/api/*` endpoints require the internal auth header checked by `verifyInternalAuth.js`:

```http
x-internal-secret: <INTERNAL_API_KEY>
Content-Type: application/json
```

### 1. Start Verification & Generate 3 Questions
`POST /api/verify/start`

**Request Body:**
```json
{
  "userId": "user-123",
  "repoUrl": "https://github.com/owner/public-repo",
  "branch": "main",
  "topicOrMilestone": "Spring Boot REST API"
}
```
- `userId` and `repoUrl` are **required**.
- `branch` is optional (defaults to the repository's `default_branch`).

**Response (`201 Created` or `200 OK`):**
```json
{
  "success": true,
  "sessionId": "67a1b2c3d4e5f67890123456",
  "status": "PENDING_QUIZ",
  "verification": {
    "passedCodeCheck": true,
    "confidence": 0.92,
    "summary": "Repository implements REST controllers and service layer matching the milestone.",
    "detectedConcepts": ["REST API", "Express", "Middleware"]
  },
  "questions": [
    {
      "id": "q1",
      "question": "In src/controllers/userController.js, what status code is returned when...",
      "type": "mcq",
      "options": ["200", "201", "400", "404"],
      "referencedFile": "src/controllers/userController.js"
    },
    {
      "id": "q2",
      "question": "Why does src/middlewares/auth.js use timingSafeEqual instead of ===?",
      "type": "short_answer",
      "options": [],
      "referencedFile": "src/middlewares/auth.js"
    },
    {
      "id": "q3",
      "question": "How is database connection failure handled in src/config/db.js?",
      "type": "short_answer",
      "options": [],
      "referencedFile": "src/config/db.js"
    }
  ]
}
```
> **Security Note:** Never return `expectedAnswer` or `rubric` in the `/start` response. Keep them stored only in MongoDB for grading in `/submit`.

If the LLM determines the repository does not contain valid/relevant code (`passedCodeCheck: false`), save the session with `status: "CODE_REJECTED"` and `questions: []`.

---

### 2. Submit & Verify User Answers
`POST /api/verify/:sessionId/submit`

**Request Body:**
```json
{
  "userId": "user-123",
  "userAnswers": [
    "201",
    "To prevent timing attacks when comparing secret tokens.",
    "It throws an error if MONGODB_URI is missing and rejects the promise."
  ]
}
```
- `userId` is **required** and must match the `userId` that started the session (`403` otherwise).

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
      "Correct: 201 is returned upon resource creation.",
      "Correct: timingSafeEqual prevents timing side-channel attacks.",
      "Mostly correct: also note how app startup exits if connectDB() rejects."
    ]
  }
}
```

### Session Status Lifecycle (`VerificationSession.js`)
- `CODE_REJECTED`: Repo code did not pass the initial relevance/quality check.
- `PENDING_QUIZ`: 3 questions generated; waiting for user answers.
- `PASSED`: User answers evaluated and passed (e.g. `score >= 70`).
- `FAILED`: User answers evaluated and did not pass.

---

## Running Locally

```bash
cd services/github-verification-service
npm install
npm run dev
```
