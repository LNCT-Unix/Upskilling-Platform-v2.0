# Revision Roadmap Service (`revision-roadmap-service`)

Internal Node.js (Express + Mongoose + Groq + Kafka) microservice for the Upskilling Platform. Because the main learning roadmap is static in PostgreSQL, `revision-roadmap-service` adapts dynamically when a learner fails a skill milestone test—generating a focused recovery plan with study topics, alternative conceptual resources, and a trackable checklist stored in MongoDB.

It supports both:
- **Asynchronous Kafka integration** (recommended for milestone failure generation: `roadmap.revision.requested` → `roadmap.revision.completed`)
- **Synchronous HTTP API** (for reading active adaptations, toggling checklist items, or direct HTTP fallback)

---

## Tech Stack
- **Runtime:** Node.js (CommonJS)
- **Framework:** Express 5
- **Database:** MongoDB via Mongoose (`milestone_adaptations` collection)
- **AI:** Groq via `openai` SDK (`https://api.groq.com/openai/v1`, `openai/gpt-oss-20b`, structured JSON output)
- **Messaging:** Apache Kafka via `kafkajs`
- **API Docs:** Swagger UI (`swagger-ui-express` + `swagger-output.json`)

---

## Project Structure

```text
revision-roadmap-service/
├── src/
│   ├── app.js                                # Express app, Swagger UI, /api auth, DB & Kafka lifecycle
│   ├── config/
│   │   ├── db.js                             # MongoDB connection helper
│   │   ├── swagger.js                        # swagger-autogen script to regenerate swagger-output.json
│   │   └── swagger-output.json               # Pre-generated Swagger 2.0 spec served at /api-docs
│   ├── controllers/
│   │   └── roadmapController.js              # handleMilestoneFailure, getMilestoneAdaptations, updateAdaptationChecklist
│   ├── kafka/
│   │   ├── client.js                         # Shared KafkaJS client
│   │   ├── consumer.js                       # Consumes roadmap.revision.requested, emits completed / DLT
│   │   ├── producer.js                       # Shared Kafka producer & standard event envelope
│   │   └── topics.js                         # Kafka topic name constants
│   ├── middlewares/
│   │   ├── verifyInternalAuth.js             # Timing-safe x-internal-secret check
│   │   └── validateRoadmapRequest.js         # Request validation & requireUserId middleware
│   ├── models/
│   │   └── MilestoneAdaptation.js            # Versioned failed-milestone topics, alternative resources & checklist
│   ├── routes/
│   │   └── roadmapRoutes.js                  # /api/roadmaps/* routes
│   └── services/
│       ├── adaptationService.js              # Shared idempotent adaptation lookup/creation (HTTP + Kafka)
│       └── aiService.js                      # Groq prompt/schema, URL & checklist sanitization, archiving
├── test/
│   ├── kafka.consumer.test.js                # Unit tests for Kafka consumer + DLT (node:test)
│   └── kafka.live.test.js                    # Live Kafka round-trip test (auto-skips if :9092 unreachable)
├── .env.example
├── documentation.md                          # Spring Boot Team Integration Guide (HTTP + Kafka Contract)
└── package.json
```

---

## Environment Variables

Copy `.env.example` to `.env` and ensure Groq + Kafka variables are configured (note: `.env.example` still lists legacy `GEMINI_*` keys, whereas `src/services/aiService.js` reads `GROQ_API_KEY`, `GROQ_MODEL`, and `GROQ_BASE_URL`):

```env
PORT=3000
INTERNAL_API_KEY=your_shared_internal_secret
MONGODB_URI=mongodb://localhost:27017/upskilling_roadmaps
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-20b
GROQ_BASE_URL=https://api.groq.com/openai/v1
PROMPT_VERSION=roadmap-v1
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=revision-roadmap-service
KAFKA_GROUP_ID=revision-roadmap-group
KAFKAJS_NO_PARTITIONER_WARNING=1
```

---

## Running Locally

```bash
# 1. Start Kafka + Redis from the repository root
docker compose up -d

# 2. Start revision-roadmap-service
cd services/revision-roadmap-service
npm install
npm run dev                         # development with nodemon
# or
npm start                           # production

# 3. Run unit & live Kafka tests (node --test)
npm test
```

- **Health Check:** `GET http://localhost:3000/` → `"Hello World"`
- **Swagger UI:** `http://localhost:3000/api-docs`
- **Kafka UI:** `http://localhost:8085`

---

## Interfaces Overview

### Kafka Topics
| Topic | Direction | Purpose |
| :--- | :--- | :--- |
| `roadmap.revision.requested` | Consumed | Triggers AI revision roadmap generation on milestone failure (idempotent on `requestId` / `attemptId`). |
| `roadmap.revision.completed` | Produced | Emitted as flat JSON (`requestId`, `userId`, `attemptId`, `skillId`, `skillSlug`, `adaptationId`, `status`, `errorMessage`) with `COMPLETED` or `FAILED`. |
| `roadmap.revision.requested.dlt` | Produced | Dead-letter topic for malformed JSON, validation errors, or failed processing. |

### HTTP Endpoints (`/api/roadmaps`)
All `/api/roadmaps/*` routes require `x-internal-secret: <INTERNAL_API_KEY>`.

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/roadmaps/milestone-failed` | Synchronous HTTP endpoint to generate/reuse a milestone adaptation. |
| `GET` | `/api/roadmaps/adaptations/me` | Fetch the latest `ACTIVE` adaptation for `skillSlug`/`skillId`, or all `ACTIVE` adaptations for `userId`. |
| `PATCH` | `/api/roadmaps/adaptations/:adaptationId/checklist` | Toggle a checklist item (`completed: true/false`) and recalculate `percentComplete`. |

For full HTTP schemas, Kafka event contracts, and Spring Boot integration instructions, see [documentation.md](./documentation.md).
