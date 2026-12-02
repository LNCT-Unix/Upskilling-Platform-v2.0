# Roadmap Service (`roadmap-service`)

Internal Node.js (Express + Mongoose + Google Gemini) microservice for the Upskilling Platform. Because the main learning roadmap is static in PostgreSQL, `roadmap-service` adapts dynamically when a learner fails a skill milestone test—generating a focused recovery plan with study topics, alternative conceptual resources, and a trackable checklist stored in MongoDB.

---

## Tech Stack
- **Runtime:** Node.js (CommonJS)
- **Framework:** Express 5
- **Database:** MongoDB via Mongoose (`milestone_adaptations` collection)
- **AI:** Google Gemini via `@google/genai` (structured JSON output)

---

## Project Structure

```text
roadmap-service/
├── src/
│   ├── app.js                                # Express app, global /api auth, route mounting, DB startup
│   ├── config/
│   │   └── db.js                             # MongoDB connection helper
│   ├── controllers/
│   │   └── roadmapController.js              # handleMilestoneFailure, getMilestoneAdaptations, updateAdaptationChecklist
│   ├── middlewares/
│   │   ├── verifyInternalAuth.js             # Timing-safe x-internal-secret check
│   │   └── validateRoadmapRequest.js         # Request validation & requireUserId middleware
│   ├── models/
│   │   └── MilestoneAdaptation.js            # Versioned failed-milestone topics, alternative resources & checklist
│   ├── routes/
│   │   └── roadmapRoutes.js                  # /api/roadmaps/* routes
│   ├── services/
│   │   └── aiService.js                      # Gemini prompt/schema, URL & checklist sanitization, archiving
│   └── webhooks/
│       ├── github.routes.js                  # POST /api/webhooks/github (raw JSON, public webhook mount)
│       ├── github.controller.js              # Logs GitHub x-github-event & push metadata
│       └── github.service.js                 # Placeholder for webhook domain logic
├── test/
│   └── milestoneAdaptation.test.js           # Unit tests (node --test)
├── documentation.md                          # Spring Boot Team Integration Guide (API Contract)
├── package.json
└── .env
```

---

## Environment Variables (`.env`)

```env
PORT=3000
MONGODB_URI=mongodb://localhost:27017/upskilling_roadmaps
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash
INTERNAL_API_KEY=your_shared_internal_secret
```

---

## Running Locally & Testing

```bash
npm install
npm run dev                         # development with nodemon
# or
npm start                           # production

node --test test/milestoneAdaptation.test.js   # run unit tests
```

---

## API Endpoints

### Internal Roadmap Adaptation Endpoints (`/api/roadmaps`)

All `/api/roadmaps/*` routes require `x-internal-secret: <INTERNAL_API_KEY>`.

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/roadmaps/milestone-failed` | Generate a focused study plan, alternative conceptual resources, and checklist when a learner fails a milestone test (idempotent on `requestId` / `attemptId`). |
| `GET` | `/api/roadmaps/adaptations/me` | Fetch the latest `ACTIVE` adaptation for `skillSlug`/`skillId`, or all `ACTIVE` adaptations for `userId`. |
| `PATCH` | `/api/roadmaps/adaptations/:adaptationId/checklist` | Toggle a checklist item (`completed: true/false`) and recalculate `percentComplete`. |

### Public Health & Webhook Endpoints

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Service health check (`"Hello World"`). |
| `POST` | `/api/webhooks/github` | Public (raw JSON) | Mounted before `verifyInternalAuth`; parses raw `application/json`, logs `x-github-event` and `push` details (`repository.full_name`, `ref`, `commits.length`), and returns `200`. |

For full request/response schemas, sample payloads, and Spring Boot integration rules, see [documentation.md](./documentation.md).
