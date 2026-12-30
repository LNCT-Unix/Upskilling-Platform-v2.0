# AI Service (`services/ai-service`)

Formerly `services/revision-roadmap-service`. Internal Node.js (Express 5 + Mongoose + Groq + Kafka) microservice powering AI features for the Upskilling Platform:

1. **Milestone-failure revision adaptations** — generates focused study recovery plans, alternative `https://` resources, and trackable checklists stored in MongoDB (`milestone_adaptations`).
2. **Mentor AI content generation** — generates draft track skills and MCQ assessment questions (stateless, returned over Kafka or HTTP mirror routes).

> **Backward compatibility:** All external contracts used by Spring Boot (`gateway`) remain unchanged: port `3000`, `/api/roadmaps/*` routes, `x-internal-secret` auth, Kafka topic names, `KAFKA_GROUP_ID=revision-roadmap-group`, and flat JSON event payloads.

---

## Tech Stack
- **Runtime:** Node.js (CommonJS)
- **Framework:** Express 5
- **Database:** MongoDB via Mongoose (`milestone_adaptations`)
- **AI:** Groq via `openai` SDK (`chat.completions.create`, `https://api.groq.com/openai/v1`, default `openai/gpt-oss-20b`)
- **Messaging:** Apache Kafka via `kafkajs`
- **API Docs:** Swagger UI (`/api-docs`)

---

## Project Structure

```text
services/ai-service/
├── src/
│   ├── app.js                                # Composition root: mounts both feature routers, /health, /api-docs
│   ├── config/
│   │   ├── db.js                             # MongoDB connection helper
│   │   ├── swagger.js                        # Optional swagger-autogen script (requires swagger-autogen)
│   │   └── swagger-output.json               # OpenAPI/Swagger 2.0 spec served at /api-docs
│   ├── features/
│   │   ├── revision-adaptation/              # Milestone-failure recovery plans (HTTP + Kafka + MongoDB)
│   │   │   ├── model.js                      # Mongoose schema (collection: milestone_adaptations)
│   │   │   ├── prompt.js                     # Prompt builder + PROMPT_VERSION env handling
│   │   │   ├── sanitize.js                   # Topic, HTTPS URL, and checklist sanitization
│   │   │   ├── validator.js                  # Request validation
│   │   │   ├── service.js                    # Idempotency (incl. E11000 race), LLM call, archiving
│   │   │   ├── controller.js                 # HTTP handlers
│   │   │   ├── kafkaHandler.js               # roadmap.revision.requested handler + DLT/completion events
│   │   │   └── routes.js                     # /milestone-failed, /adaptations/*
│   │   └── mentor-content/                   # Mentor draft skills & MCQ assessments (HTTP + Kafka)
│   │       ├── prompts.js                    # Skill & assessment prompt builders
│   │       ├── sanitize.js                   # Cycle removal & MCQ option normalization
│   │       ├── validator.js                  # Shared HTTP + Kafka input parsers
│   │       ├── service.js                    # generateSkills, generateAssessments
│   │       ├── controller.js                 # HTTP handlers mirroring MentorAiCompletedEvent
│   │       ├── kafkaHandler.js               # mentor.ai.requested handler + DLT/completion events
│   │       └── routes.js                     # /mentor/skills, /mentor/assessments
│   ├── kafka/
│   │   ├── client.js                         # Shared KafkaJS client (default clientId: ai-service)
│   │   ├── consumer.js                       # Thin dispatcher: topic -> feature kafkaHandler
│   │   ├── producer.js                       # Shared producer & raw/envelope helpers
│   │   └── topics.js                         # Kafka topic constants
│   └── shared/
│       ├── llmClient.js                      # Groq client, timeout, json_object fallback, JSON parsing
│       ├── textUtils.js                      # text(), slugify(), normalizeDifficulty(), isValidUserId()
│       └── middleware/
│           ├── verifyInternalAuth.js         # Timing-safe x-internal-secret check
│           ├── requireUserId.js              # Resolves gateway-injected userId
│           └── errorHandler.js               # Malformed JSON & fallback error handler
├── test/
│   ├── kafka.consumer.test.js                # Unit tests for Kafka handlers & DLT routing
│   ├── kafka.live.test.js                    # Live Kafka round-trip (auto-skips if :9092 unreachable)
│   └── services.unit.test.js                 # Unit tests for shared helpers, sanitizers, validators
├── .env.example
├── Dockerfile
├── documentation.md                          # Spring Boot integration contract (HTTP + Kafka)
└── package.json
```

---

## Endpoints (`/api/roadmaps/*` — requires `x-internal-secret`)

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/` | Liveness check (`{ status: "ok", service: "ai-service" }`) |
| `GET` | `/health` | Readiness check including MongoDB state (`200` / `503`) |
| `GET` | `/api-docs` | Swagger UI (public) |
| `POST` | `/api/roadmaps/milestone-failed` | Create or idempotently reuse a milestone adaptation |
| `GET` | `/api/roadmaps/adaptations/me` | Fetch user adaptations (`?userId=...`, optional `skillSlug`, `skillId`, `includeArchived`) |
| `PATCH` | `/api/roadmaps/adaptations/:adaptationId/checklist` | Toggle checklist item completion |
| `POST` | `/api/roadmaps/mentor/skills` | HTTP mirror of `mentor.ai.requested` (`SKILLS`) |
| `POST` | `/api/roadmaps/mentor/assessments` | HTTP mirror of `mentor.ai.requested` (`ASSESSMENTS`) |

---

## Kafka Topics

| Topic | Direction | Purpose |
| :--- | :--- | :--- |
| `roadmap.revision.requested` | Consume | Generate/reuse revision adaptation on milestone failure |
| `roadmap.revision.completed` | Produce | Flat `RevisionRoadmapCompletedEvent` |
| `roadmap.revision.requested.dlt` | Produce | Dead-letter topic for parse/validation/processing errors |
| `mentor.ai.requested` | Consume | Generate draft `SKILLS` or `ASSESSMENTS` for mentors |
| `mentor.ai.completed` | Produce | Flat `MentorAiCompletedEvent` |
| `mentor.ai.requested.dlt` | Produce | Dead-letter topic for mentor AI errors |

---

## Running & Testing

```bash
cp .env.example .env
npm install
npm run dev     # nodemon src/app.js
npm test        # node --test (live Kafka test auto-skips if :9092 is unavailable)
```

---

## Notes on Future Renames
- **Spring Boot Gateway (`gateway/`):** No changes were required during this rename. `ROADMAP_SERVICE_BASE_URL`, `ROADMAP_SERVICE_INTERNAL_SECRET`, `/api/roadmaps/*`, and all Kafka topic names continue to work as-is.
- **Kafka consumer group:** `KAFKA_GROUP_ID` defaults to `revision-roadmap-group` so existing offsets are preserved. Only change it with an explicit offset migration plan.
