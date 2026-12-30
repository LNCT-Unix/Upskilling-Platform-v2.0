# octoByte — Updated System Design (Sprint 3)

**Platform:** AI Upskilling Platform v2.0 (`octoByte`)  
**Scope:** Current Sprint 3 architecture across `frontend/`, `gateway/`, `services/`, infrastructure (`docker-compose.yml`), PostgreSQL (`V1`–`V35`), MongoDB, Redis, and Apache Kafka.

---

## 1. High-Level System Architecture

The platform follows a **Gateway-Mediated Event-Driven Microservices Architecture**. The React 19 SPA communicates exclusively with the Spring Boot 4.1.2 Gateway over HttpOnly cookie-authenticated and CSRF-protected HTTP APIs. The Gateway coordinates synchronous reads/writes with **PostgreSQL** and **Redis**, and orchestrates AI-heavy workloads across internal **Node.js/Express 5 microservices** over **x-internal-secret HTTP** and **Apache Kafka**.

```mermaid
flowchart TB
    User(["Learner / Browser"])
    GH(["GitHub OAuth2 & Public Repos API"])
    Groq(["Groq LLM API\n(openai/gpt-oss-20b)"])

    subgraph FE["Frontend — React 19 + Vite 6 + Tailwind v4 (:5173)"]
        Router["React Router v7\n/, /login, /signup, /oauth2/callback,\n/dashboard, /assessment, /skills,\n/roadmap, /profile, /github-connect,\n/milestone-assessment/:skillId,\n/coding-workspace/:skillId"]
        AuthClient["auth.js\nHttpOnly Cookies + XSRF-TOKEN\nAuto-Refresh Fetch Wrapper"]
        Proxy["Vite Dev Proxy\n/api/* -> 127.0.0.1:8080"]
    end

    subgraph GW["Gateway API — Spring Boot 4.1.2 / Java 21 (:8080)"]
        Sec["Spring Security\nJwtAuthenticationFilter (Cookie/Bearer)\nCSRF (XSRF-TOKEN) + Origin Validation + GitHub OAuth2"]
        AuthCtrl["AuthController + UserSessionService\n/api/auth/* (register, login, refresh, logout, sessions, me)"]
        CoreCtrl["SkillGraphController, AssessmentController,\nRoadmapPageController, MilestoneController,\nSkillQuestionController, RoadmapController"]
        RevCtrl["RevisionRoadmapsController\n/api/revision-roadmaps/* (202 Accepted + Polling)"]
        GHCtrl["GitHubRepositoryController & GitHubVerificationController\n/api/github/repository, /api/github/verify/*"]
        CodeCtrl["CodeVerificationController\n/api/code-verification/verify (501 Scaffolded)"]
    end

    subgraph INFRA["Caching & Event Bus (docker-compose.yml)"]
        Redis[("Redis 7 (:6379)\nSkill Graph (6h), Roadmap (12h),\nUser Auth Lookups (5m)")]
        Kafka[["Apache Kafka 3.9.0 (:9092)\n+ Kafka UI (:8085)"]]
    end

    subgraph SVC["Internal Microservices (services/)"]
        RevSvc["ai-service (:3000)\nExpress 5 + x-internal-secret\nKafka Consumer/Producer + Swagger"]
        GHVerSvc["github-verification-service (:3002)\nExpress 5 + Octokit + x-internal-secret\nKafka Producer/Consumer + Swagger"]
        CodeExec["code-execution-engine (Scaffolded)\nTypeScript + Express 5 + dockerode\neclipse-temurin:21-jdk Sandbox"]
    end

    subgraph DB["Persistence Layer"]
        PG[("PostgreSQL + Flyway (V1–V35)\nusers, user_sessions, tracks, skills,\nskill_dependencies, questions, milestone_*,\ncategories/steps/topics/resources,\ncoding_questions, user_track_repositories")]
        MG[("MongoDB (Mongoose)\nmilestone_adaptations,\nverificationsessions")]
    end

    User <--> Router <--> AuthClient <--> Proxy <--> Sec
    GH <-. "OAuth2 Login" .-> Sec
    Sec <--> AuthCtrl & CoreCtrl & RevCtrl & GHCtrl & CodeCtrl

    Sec <-. "Auth Cache (Read / Evict)" .-> Redis
    CoreCtrl <-. "Graph & Roadmap Cache\n(Read / Populate)" .-> Redis
    AuthCtrl & CoreCtrl & GHCtrl <--> PG

    RevCtrl -- "Publish roadmap.revision.requested" --> Kafka
    Kafka -- "Consume request" --> RevSvc
    RevSvc -- "Publish roadmap.revision.completed" --> Kafka
    Kafka -- "Consume completion" --> RevCtrl
    RevSvc <-- "Prompt / Structured Plan" --> Groq
    RevSvc <-- "Read / Write milestone_adaptations" --> MG
    RevCtrl <-. "GET /me, PATCH /checklist\n(x-internal-secret)" .-> RevSvc

    GHCtrl <-- "POST /api/verify/start & /:id/submit\n(x-internal-secret)" --> GHVerSvc
    GHVerSvc <-- "Octokit Repo Snapshot" --> GH
    GHVerSvc <-- "Code Check / Q&A / Grading" --> Groq
    GHVerSvc <-- "Read / Write verificationsessions" --> MG
    GHVerSvc -- "Publish github.verification.completed" --> Kafka
    Kafka -- "Consume verification event" --> GHCtrl

    CodeCtrl <-. "Planned Integration" .-> CodeExec
```

---

## 2. Core Architectural Subsystems

### 2.1 Authentication, Multi-Device Sessions & Concurrency Safety
- **HttpOnly Cookie Transport + Refresh Rotation:** `AuthController` (`POST /api/auth/login`, `POST /api/auth/oauth2/exchange`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `POST /api/auth/logout-all`) issues short-lived JWT `access_token` cookies (`path=/`) and rotating `refresh_token` cookies (`path=/api/auth/refresh`), backed by `user_sessions` in PostgreSQL (`V34__user_sessions.sql`).
- **CSRF & Frontend Auto-Refresh:** Mutating browser requests require `X-XSRF-TOKEN` matching the `XSRF-TOKEN` cookie (`GET /api/auth/csrf`). `frontend/src/api/auth.js` injects credentials (`credentials: "include"`), attaches `X-XSRF-TOKEN`, and transparently deduplicates concurrent `401` refresh retries.
- **Duplicate-Email Race Condition Fix:** `AuthService.register()` normalizes email, performs a pre-check, calls `userRepository.saveAndFlush(user)`, and catches `DataIntegrityViolationException` to return `409 Conflict` deterministically under concurrent signups.

### 2.2 Redis Caching Layer
Configured in `CacheConfig.java` with `RedisCacheManager` (null values disabled, non-blocking `CacheErrorHandler` that logs warnings on Redis outages instead of failing requests):

| Cache Name | Service | TTL | Purpose |
| :--- | :--- | :--- | :--- |
| `static-skill-graph` | `SkillGraphCacheService` | `6h` | Static DAG node/edge payload per track |
| `skill-graph-topo` | `SkillGraphCacheService` | `6h` | Kahn's topological ordering of active skills |
| `skill-graph-edges` | `SkillGraphCacheService` | `6h` | Active skill prerequisite edges |
| `roadmap-structure` | `RoadmapStructureCacheService` | `12h` | Static `categories` → `steps` → `topics` hierarchy |
| `user-auth` | `CachedUserLookupService` | `5m` | Authenticated user principal lookup (evicted on registration/updates) |

### 2.3 Event-Driven Messaging (Apache Kafka)
Provisioned via `docker-compose.yml` (`apache/kafka:3.9.0` on `:9092`, `kafka-ui` on `:8085`). Gateway configures topics in `KafkaTopicConfig.java` (3 partitions each) and isolates Spring Java-headerless Node.js consumers via `GitHubVerificationKafkaConfig.java`:

| Pipeline | Topics | Flow |
| :--- | :--- | :--- |
| **AI Revision Roadmaps** | `roadmap.revision.requested`, `roadmap.revision.completed`, `roadmap.revision.requested.dlt` | Gateway (`RoadmapKafkaProducer`) emits failed milestone context and returns `202 Accepted` with `requestId`; `ai-service` generates targeted recovery plans via Groq (`openai/gpt-oss-20b`), saves to MongoDB (`milestone_adaptations`), and emits flat `COMPLETED` / `FAILED` events consumed by `RoadmapKafkaConsumer` (`RoadmapRevisionStatusStore`). |
| **Mentor AI Content** | `mentor.ai.requested`, `mentor.ai.completed`, `mentor.ai.requested.dlt` | Gateway (`MentorAiKafkaProducer`) queues `SKILLS` / `ASSESSMENTS` jobs; `ai-service` generates draft content via Groq and emits flat `MentorAiCompletedEvent` consumed by `MentorAiKafkaConsumer`. |
| **GitHub Repo Verification** | `github.verification.completed` (plus `github.verification.requested*`, `questions.generated`, and `submission*` topics in Node service) | Gateway (`GitHubVerificationController` → `GitHubVerificationClient`) proxies `/api/github/verify/start` and `/{sessionId}/submit` to `github-verification-service` (`:3002`); upon terminal evaluation (`PASSED` / `FAILED`), the Node service emits flat `github.verification.completed` events consumed by `GitHubVerificationKafkaConsumer` (`GitHubVerificationStatusStore`) to update session status and `user_skill_mastery` (`MASTERED`) in PostgreSQL. |

### 2.4 GitHub Code Extraction & Verification Pipeline
- **Repository Tracking (`V33`):** `user_track_repositories` stores one linked repository per `(user_id, track_id)`, managed via `GitHubRepositoryController` (`/api/github/repository`).
- **Verification Service (`services/github-verification-service` `:3002`):** Uses `@octokit/rest` (`githubService.js`) to extract up to 10 code files (max 20,000 chars) from public repos, runs Groq code relevance verification and generates 3 code-grounded questions (`aiService.js`), evaluates learner answers, stores `VerificationSession` documents in MongoDB, and publishes completion events to Kafka.

### 2.5 Coding Practice Workspace & Execution Sandbox
- **Curriculum & Persistence:** `V31__coding_questions.sql` and `V32__map_coding_questions_to_topics.sql` seed 48 backend coding questions linked to roadmap topics, served via `GET /api/roadmap/questions`.
- **Frontend & Execution Engine:** `frontend` provides `/coding-workspace/:skillId` (`CodingWorkspace.jsx`, `CodeEditor.jsx` using `@monaco-editor/react`, `ProblemPanel.jsx`, `TestCases.jsx`, `SubmissionResult.jsx`). `services/code-execution-engine` implements `executeJava()` (`src/services/java.executor.ts` via `dockerode` and `eclipse-temurin:21-jdk`), though it does not yet expose an Express HTTP server/routes. Gateway's `POST /api/code-verification/verify` (`CodeVerificationController.java`) is currently scaffolded (`501 Not Implemented`) pending `CodeVerificationService` integration.

---

## 3. Data Layer Summary

- **PostgreSQL (`Flyway V1`–`V35`):** Users & multi-device sessions (`users`, `user_sessions`), Skill DAG (`tracks`, `skill_categories`, `skills`, `skill_dependencies`, `user_skill_mastery`), Diagnostics & Milestones (`questions`, `assessment_*`, `milestone_*`), Static Roadmap (`categories`, `steps` linked 1:1 to `skills` via `V30`, `topics`, `resources`, `user_progress`), Coding Practice (`coding_questions`), and GitHub Repo Tracking (`user_track_repositories`).
- **MongoDB:** `milestone_adaptations` (`ai-service`) and `verificationsessions` (`github-verification-service`).
- **Redis 7:** Ephemeral read-through cache for DAG, roadmap structure, and user auth lookups.

---

## 4. Remaining Sprint 3 Hardening Targets

1. **Code Validation Integration:** Implement `CodeVerificationService` in `gateway/` and connect `POST /api/code-verification/verify` to `services/code-execution-engine`.
2. **Database Replication & HA:** Add scheduled backup/replication scripts syncing local PostgreSQL instances to cloud-hosted database providers for failover resilience.
3. **Environment-Specific Profiles:** Split Gateway and microservice configurations into explicit `dev` / `prod` profiles (`application-dev.properties`, `application-prod.properties`, and environment-scoped `.env` templates).
