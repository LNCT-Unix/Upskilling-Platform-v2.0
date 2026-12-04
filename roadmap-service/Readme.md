# Roadmap Service (`roadmap-service`)

Internal Node.js (Express + Mongoose + Google Gemini) service for the Upskilling Platform. It owns the roadmap page, learner progress, resources, and generated milestone recovery plans in MongoDB. Spring Boot remains the authenticated gateway and the source of milestone attempt records.

---

## Tech Stack
- **Runtime:** Node.js (CommonJS)
- **Framework:** Express 5
- **Database:** MongoDB via Mongoose (`roadmaps`, `roadmap_progress`, and `milestone_adaptations` collections)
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
│   │   ├── roadmapController.js              # Revision plans and checklist updates
│   │   └── roadmapPageController.js          # Roadmap structure, progress, and resources
│   ├── middlewares/
│   │   ├── verifyInternalAuth.js             # Timing-safe x-internal-secret check
│   │   └── validateRoadmapRequest.js         # Request validation & requireUserId middleware
│   ├── models/
│   │   ├── MilestoneAdaptation.js            # Generated recovery plans
│   │   ├── Roadmap.js                        # Static roadmap data by track
│   │   └── RoadmapProgress.js                # Learner topic completion
│   ├── routes/
│   │   └── roadmapRoutes.js                  # /api/roadmaps/* routes
│   ├── scripts/
│   │   └── migrateRoadmapFromPostgres.js      # One-time SQL-to-MongoDB import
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

## Move the existing roadmap data to MongoDB

Before switching the gateway to the MongoDB endpoints, run the one-time, repeatable import from the existing PostgreSQL database. Create `roadmap-service/.env` from `.env.example` and set `MONGODB_URI` to a reachable destination MongoDB database (the example uses local MongoDB). Set `ROADMAP_SOURCE_PG_URL` in the environment to the gateway PostgreSQL URL, then run:

```bash
npm run migrate:roadmap
```

The import copies active roadmap tracks, categories, steps, topics, resources, and learner progress. It does not delete PostgreSQL data. `ROADMAP_SOURCE_PG_URL` is only needed for this import; normal service requests use MongoDB.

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
| `GET` | `/api/roadmaps/page?track=<slug>` | Read the roadmap structure from MongoDB. |
| `GET` | `/api/roadmaps/page/progress?track=<slug>` | Read the learner's completed topics. |
| `PUT` | `/api/roadmaps/page/progress/:topicKey?track=<slug>` | Mark a topic done or not done. |
| `GET` | `/api/roadmaps/page/topics/:topicKey/resources?track=<slug>&type=<type>` | Read a topic's learning resources. |

### Public Health & Webhook Endpoints

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Service health check (`"Hello World"`). |
| `POST` | `/api/webhooks/github` | Public (raw JSON) | Mounted before `verifyInternalAuth`; parses raw `application/json`, logs `x-github-event` and `push` details (`repository.full_name`, `ref`, `commits.length`), and returns `200`. |

For full request/response schemas, sample payloads, and Spring Boot integration rules, see [documentation.md](./documentation.md).
