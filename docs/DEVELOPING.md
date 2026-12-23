<p align="center">
  <img src="../frontend/src/assets/octobyte-logo.jpeg" alt="octoByte — AI Learning Platform" width="220" />
</p>

<h1 align="center">Developing octoByte (AI Upskilling Platform v2.0)</h1>

<p align="center">
  Architecture, data stores, internal contracts, and testing reference for contributors. For install and usage steps, see <a href="../Readme.md">Readme.md</a>.
</p>

---

## System Architecture

The platform pairs a React 19 **SPA** (Single-Page Application) with a Spring Boot 4.1.2 Gateway, PostgreSQL (**Flyway** `V1`–`V35`), Redis 7, Apache Kafka 3.9.0, MongoDB 7, and Node.js Express 5 microservices under `services/`.

```mermaid
flowchart TB
    User(["Learner / Browser"])
    GH(["GitHub OAuth2 & REST API"])
    Groq(["Groq LLM\n(openai/gpt-oss-20b)"])

    subgraph FE["Frontend — React 19 + Vite 6 + Tailwind v4 (:5173)"]
        Router["React Router v7\nApp.jsx"]
        Api["src/api/auth.js\nHttpOnly Cookies + XSRF-TOKEN + Auto-Refresh"]
    end

    subgraph GW["Gateway — Spring Boot 4.1.2 / Java 21 (:8080)"]
        Sec["SecurityConfig + JwtAuthenticationFilter\nCSRF + Origin Filter + GitHub OAuth2"]
        AuthCtrl["AuthController + UserSessionService"]
        GraphCtrl["SkillGraphController, RoadmapController,\nSkillQuestionController, AssessmentController"]
        RoadCtrl["RoadmapPageController & MilestoneController"]
        RevCtrl["RevisionRoadmapsController\n(202 Accepted + In-Memory Status Store)"]
        GHCtrl["GitHubRepositoryController &\nGitHubVerificationController (202 Accepted + Status Store)"]
        MentorCtrl["MentorTrackController (MENTOR / ADMIN)"]
        CodeCtrl["CodeVerificationController (501 Stub)"]
    end

    subgraph INFRA["Infrastructure (docker-compose.yml)"]
        Redis[("Redis 7 (:6379)")]
        Kafka[["Apache Kafka 3.9.0 (:9092)\n+ Kafka UI (:8085)"]]
        MG[("MongoDB 7 (:27017)")]
        PG[("PostgreSQL (external or gateway Dockerfile)\nFlyway V1–V35")]
    end

    subgraph SVC["Microservices (services/)"]
        RevSvc["revision-roadmap-service (:3000)\nExpress 5 CJS + Mongoose + KafkaJS"]
        GHVerSvc["github-verification-service (:3002)\nExpress 5 ESM + Octokit + Mongoose + KafkaJS"]
        CodeExec["code-execution-engine (:3003)\nExpress 5 ESM + Zod + Dockerode (standalone)"]
    end

    User <--> Router <--> Api <--> Sec
    GH <-. "OAuth2 Login" .-> Sec
    Sec <--> AuthCtrl & GraphCtrl & RoadCtrl & RevCtrl & GHCtrl & MentorCtrl & CodeCtrl

    Sec <-. "userAuth cache (5m)" .-> Redis
    GraphCtrl & RoadCtrl <-. "DAG (6h) & roadmap (12h)" .-> Redis
    AuthCtrl & GraphCtrl & RoadCtrl & GHCtrl & MentorCtrl <--> PG

    RevCtrl -- "roadmap.revision.requested" --> Kafka
    Kafka -- "consume" --> RevSvc
    RevSvc -- "roadmap.revision.completed" --> Kafka
    Kafka -- "consume" --> RevCtrl
    RevCtrl <-. "GET /me, PATCH /checklist\n(x-internal-secret)" .-> RevSvc
    RevSvc <--> Groq
    RevSvc <--> MG

    GHCtrl -- "github.verification.requested\ngithub.verification.submission.requested" --> Kafka
    Kafka -- "consume" --> GHVerSvc
    GHVerSvc -- "github.verification.questions.generated\ngithub.verification.completed" --> Kafka
    Kafka -- "consume" --> GHCtrl
    GHVerSvc <--> GH
    GHVerSvc <--> Groq
    GHVerSvc <--> MG

    CodeCtrl <-. "Not connected yet" .-> CodeExec
```

---

## Repository Structure

```text
Upskilling-Platform-v2.0/
├── Readme.md                             # User-facing documentation
├── docker-compose.yml                    # Redis, Kafka, Kafka UI, MongoDB, roadmap & GitHub services
├── run.ps1                               # Windows backend + Cloudflare Quick Tunnel launcher
├── docs/
│   └── DEVELOPING.md                     # This file
├── Documentation/                        # Design notes, diagrams, and moved GeneralController.java
│   ├── SystemDesign.md
│   ├── FeatureArchitectureGuide.md
│   ├── RATE_LIMITING.md
│   ├── Sprint3_Summary_Report.pdf
│   ├── GeneralController.java            # Moved out of gateway/ in current working tree
│   ├── Database/database-er-diagram.png
│   ├── Frontend/                         # Authentication Flowchart.png, flowFrontend.png
│   └── Gateway/                          # AssessmentArchitecture.md, IrtAssessment.md, etc.
├── frontend/                             # React 19 + Vite 6 + Tailwind CSS v4 SPA
│   ├── vite.config.js                    # Dev proxy (/api) and Vitest jsdom config
│   └── src/
│       ├── App.jsx                       # Lazy-loaded routes
│       ├── api/                          # config.js, auth.js
│       ├── components/                   # landing, auth, layout, dashboard, assessment,
│       │                                 # skillgraph, roadmap, coding, profile, github
│       ├── pages/legal/                  # PrivacyPolicy, TermsOfService, CookiePolicy
│       ├── services/codingService.js
│       └── test/                         # 12 Vitest test files
├── gateway/                              # Java 21 + Spring Boot 4.1.2 Gateway
│   ├── pom.xml
│   ├── Dockerfile & docker-entrypoint.sh # Bundles Gateway JAR + embedded PostgreSQL
│   └── src/
│       ├── main/java/com/aiupskillingplatform/
│       │   ├── config/                   # CacheConfig, FlywayConfig, KafkaConfig, OpenApiConfig, JacksonConfig
│       │   ├── controllers/              # auth, CodeVerification, dag, github, IrtAssessment, mentor, milestone, roadmap
│       │   ├── dto/                      # Request/response DTOs and Kafka event records
│       │   ├── entities/                 # JPA entities
│       │   ├── enums/                    # Role, UserStatus, Difficulty
│       │   ├── repositories/             # Spring Data JPA repositories
│       │   ├── security/                 # SecurityConfig, JwtAuthenticationFilter, CachedUserLookupService
│       │   └── services/                 # Domain services, Kafka producers/consumers, status stores
│       ├── main/resources/
│       │   ├── application.properties
│       │   ├── .env.example
│       │   └── db/migration/             # Flyway V1–V35
│       └── test/                         # 11 JUnit test files
├── roadmap-service/                      # Leftover directory (contains only node_modules/)
└── services/
    ├── revision-roadmap-service/         # Express 5 (CJS) + Mongoose + Groq + Kafka (:3000)
    ├── github-verification-service/      # Express 5 (ESM) + Octokit + Mongoose + Groq + Kafka (:3002)
    └── code-execution-engine/            # Express 5 (ESM) + Zod + dockerode Java 21 sandbox (:3003)
```

---

## Core Workflows

### 1. Authentication, Sessions & Frontend Routes

- **Email/password auth**: `POST /api/auth/register` hashes passwords with BCrypt (cost 12) and assigns `Role.USER`. `POST /api/auth/login` creates a `user_sessions` row (`V34`) and sets HttpOnly `access_token` and rotating `refresh_token` cookies.
- **GitHub OAuth2**: `GET /oauth2/authorization/github` invokes `GitHubOAuth2UserService` and `GitHubOAuth2SuccessHandler`, which stores a short-lived exchange code in `HttpSession` and redirects to `/oauth2/callback?code=...`. The SPA posts that code to `POST /api/auth/oauth2/exchange` to receive HttpOnly cookies.
- **CSRF & origin checks**: `SecurityConfig` uses `CookieCsrfTokenRepository.withHttpOnlyFalse()` (`XSRF-TOKEN` cookie), ignoring `/api/auth/login`, `/api/auth/register`, and pure `Authorization: Bearer` requests (when no auth cookie is present). `originValidationFilter` checks `Origin`/`Referer` on unsafe HTTP methods whenever auth cookies are sent.
- **JWT lookup cache**: `JwtAuthenticationFilter` accepts `access_token` cookie or `Authorization: Bearer <token>` and looks up user status/role via `CachedUserLookupService` (`userAuth` Redis cache, 5m TTL).

```mermaid
flowchart LR
    Root["/ (Landing)"] --> Login["/login"]
    Root --> Signup["/signup"]
    Login --> OAuth["/oauth2/callback"]
    OAuth --> Dash["/dashboard"]
    Login --> Dash

    subgraph Shell["AppLayout (shared Navbar)"]
        Dash --> Assess["/assessment"]
        Dash --> Skills["/skills"]
        Dash --> Roadmap["/roadmap"]
        Dash --> Profile["/profile"]
        Dash --> Preview["/github/repo-preview (local UI preview)"]
        Dash --> MS["/milestone-assessment/:skillId\n(/MilestoneAssessment)"]
        Dash --> Legal["/privacy-policy, /terms-of-service, /cookie-policy"]
    end

    Roadmap --> Coding["/coding-workspace/:skillId"]
    Roadmap --> Verify["/coding-verify/:skillSlug"]
    Wildcard["*"] -. "redirect" .-> Root
```

### 2. Skill DAG Resolution

`V2`–`V5` seed the `backend-development` track (`10000000-0000-0000-0000-000000000001`) with **33 skills** and **30 prerequisite edges**. `SkillGraphCacheService` computes a deterministic topological order using Kahn's algorithm with a `PriorityQueue` ordered by `(sortOrder, name)` and throws `IllegalStateException("Cycle detected in track graph")` if a cycle exists.

- `GET /api/tracks/{trackId}/graph` (public): returns cached static nodes (`status: null`, `masteryScore: null`) and active edges.
- `GET /api/progress/tracks/{trackId}/graph` (authenticated): overlays `user_skill_mastery`.
- `GET /api/skills/{skillId}/questions` and `PATCH /api/skills/{skillId}/unlock`: back the 5-question quick test in the Skill Graph UI.

### 3. Onboarding Diagnostic Assessment

`AssessmentService` defines a 12-skill sequence for `backend-development`:
`variables-data-types` → `classes-objects` → `list-set-map` → `relational-database-concepts` → `how-internet-works` → `spring-framework-ioc` → `operators-expressions` → `encapsulation` → `hashmap-internals` → `sql-fundamentals` → `client-server-architecture` → `dependency-injection-spring-beans`.

- `GET /api/tracks/{trackSlug}/assessment/start?difficulty=` returns step 0.
- `POST /api/tracks/{trackSlug}/assessment/answers` grades case-insensitively, unlocks the skill when correct, adjusts difficulty, and returns the next step.

### 4. Static Roadmap, Milestone Tests & Revision Roadmaps

- Roadmap structure (`categories` → `steps` → `topics` → `resources`) lives in PostgreSQL (`V13`–`V20`, `V29`–`V30`) and is cached in Redis (`roadmapStructure`, 12h TTL).
- `MilestoneService` runs 8-question attempts (`QUESTIONS_PER_ATTEMPT = 8`, `PASS_SCORE_THRESHOLD = 6`).
- On failure, `RevisionRoadmapsService.generateOnMilestoneFailure` publishes to `roadmap.revision.requested` (errors are caught so submission never rolls back).
- `services/revision-roadmap-service` (`:3000`) consumes the event, calls Groq (`openai/gpt-oss-20b`, 45s timeout), stores `milestone_adaptations` in MongoDB, and emits `roadmap.revision.completed`.
- The Gateway updates `RoadmapRevisionStatusStore` (in-memory `ConcurrentHashMap`, max 5,000 entries) and proxies `GET /me` and `PATCH /:id/checklist` over HTTP using `x-internal-secret`.

```mermaid
sequenceDiagram
    participant GW as Gateway (MilestoneService / RevisionRoadmapsService)
    participant K as Kafka
    participant RS as revision-roadmap-service (:3000)
    participant AI as Groq API
    participant MG as MongoDB

    GW->>K: Publish roadmap.revision.requested
    K->>RS: Consume request (or route bad JSON to .dlt)
    RS->>AI: Chat completions (JSON mode, 45s timeout)
    AI-->>RS: Structured recovery plan & checklist
    RS->>MG: Save milestone_adaptations
    RS->>K: Publish roadmap.revision.completed
    K->>GW: Consume -> update RoadmapRevisionStatusStore
```

### 5. GitHub Verification (Kafka-Async)

Both starting verification and submitting answers are asynchronous via Kafka:

1. `POST /api/github/verify/start` resolves `repoUrl` (from request or `user_track_repositories`), marks `QUEUED` in `GitHubVerificationStatusStore`, publishes `github.verification.requested`, and returns `202 Accepted`.
2. `services/github-verification-service` (`:3002`) fetches the public repo via Octokit (`MAX_FILES = 6`, `MAX_TOTAL_CHARS = 8000`, ignoring lockfiles, assets, build dirs, `.env*`, etc.). Path traversal (`..`) in `targetPath` is rejected with `400`.
3. Groq checks code relevance and generates 3 `short_answer` questions (`PASS_SCORE_THRESHOLD = 70`, `DEFAULT_MAX_ATTEMPTS = 3`). The service writes `verificationsessions` in MongoDB and publishes `github.verification.questions.generated`.
4. `POST /api/github/verify/{sessionId}/submit` publishes `github.verification.submission.requested` (`202 Accepted`).
5. After grading, the service emits `github.verification.completed`. The Gateway's string-based consumer (`githubVerificationKafkaListenerContainerFactory`) processes the event idempotently (`processedEventIds`) and sets `user_skill_mastery.status = "MASTERED"`, updates `masteryScore` if higher, and increments `evidenceCount` on pass.

### 6. Code Execution Engine (`:3003`, Standalone)

`services/code-execution-engine` is an ESM Express 5 service validated with `zod`:
- Supported language: `java` only (`sourceCode` and `stdin` capped at `64 KB` each).
- Isolation (`src/services/java.executor.js`): creates a fresh container from `JAVA_DOCKER_IMAGE` (`eclipse-temurin:21-jdk`) with `NetworkMode: "none"`, `ReadonlyRootfs: true`, `User: "1000:1000"`, `Memory: 256 MB`, `NanoCpus: 1`, `PidsLimit: 64`, `CapDrop: ["ALL"]`, `SecurityOpt: ["no-new-privileges:true"]`, and `/tmp` tmpfs (`64m,nosuid,nodev`).
- Timeouts and limits: `10s` compile, `3s` execute, `64 KB` combined output cap (`outputTruncated` flag). Always force-removes the container in `finally`.
- Not yet integrated with `gateway`'s `CodeVerificationController` (`501 Not Implemented`).

---

## Data Stores

### PostgreSQL (`Flyway V1`–`V35`)

```mermaid
erDiagram
    users ||--o{ user_sessions : "sessions"
    users ||--o{ assessment_attempts : "starts"
    users ||--o{ user_skill_mastery : "tracks"
    users ||--o{ user_progress : "completes"
    users ||--o{ milestone_attempts : "attempts"
    users ||--o{ user_track_repositories : "links_repo"

    tracks ||--o{ skills : "contains"
    tracks ||--o{ categories : "organizes"
    tracks ||--o{ user_track_repositories : "scoped_to"
    skill_categories ||--o{ skills : "groups"

    skills ||--o{ skill_dependencies : "prereq_or_dep"
    skills ||--o{ user_skill_mastery : "mastered_by"
    skills ||--o{ question_skills : "tagged_with"
    skills ||--o{ milestone_questions : "tested_by"
    skills ||--o{ milestone_attempts : "assessed_in"
    skills ||--o{ skill_roadmaps : "has"

    questions ||--o{ question_skills : "maps"
    assessment_attempts ||--o{ assessment_responses : "records"
    milestone_attempts ||--o{ milestone_attempt_questions : "assigns"
    milestone_questions ||--o{ milestone_attempt_questions : "included_in"

    categories ||--o{ steps : "groups"
    steps ||--o{ topics : "contains"
    topics ||--o{ resources : "has"
    topics ||--o{ user_progress : "marked_in"
    topics ||--o{ coding_question_topics : "maps"
    coding_questions ||--o{ coding_question_topics : "tagged_with"
```

Migration highlights:
- `V1`–`V11`: Core users, tracks, skills (`33`), dependencies (`30`), diagnostic questions, mastery columns (`status`, `confidence_score`, `evidence_count`), and `role`.
- `V12`: `skill_roadmaps`, `roadmap_nodes`, `user_roadmap_progress`.
- `V13`–`V20`: Roadmap `categories`, `steps`, `topics`, `resources`, and `user_progress`.
- `V21`: `users.github_id`.
- `V22`–`V27`: Milestone quiz tables, seeded questions, and FK cleanup.
- `V28`–`V30`: Initial GitHub repo tables, roadmap track linkage, and 1:1 `steps.skill_id`.
- `V31`–`V32`: `coding_questions` (`48` seeded problems) mapped to topics.
- `V33`: Unified `user_track_repositories`.
- `V34`–`V35`: `user_sessions` (refresh token rotation) and question difficulty parameter type alignment.

### Redis 7 Caches (`CacheConfig.java`)

| Cache name | Constant | Default TTL | Property |
| :--- | :--- | :--- | :--- |
| `staticSkillGraph` | `SkillGraphCacheService.STATIC_SKILL_GRAPH_CACHE` | `6h` | `app.cache.ttl.static-skill-graph` |
| `skillGraphTopo` | `SkillGraphCacheService.TOPO_CACHE` | `6h` | `app.cache.ttl.skill-graph-topo` |
| `skillGraphEdges` | `SkillGraphCacheService.EDGES_CACHE` | `6h` | `app.cache.ttl.skill-graph-edges` |
| `roadmapStructure` | `RoadmapStructureCacheService.ROADMAP_STRUCTURE_CACHE` | `12h` | `app.cache.ttl.roadmap-structure` |
| `userAuth` | `CachedUserLookupService.USER_AUTH_CACHE` | `5m` | `app.cache.ttl.user-auth` |

Cache errors are logged as warnings by a custom `CacheErrorHandler` so Redis outages degrade gracefully instead of failing requests.

### MongoDB 7 Collections

- `milestone_adaptations` (`revision-roadmap-service`): revision plans, checklists, `percentComplete`, status (`ACTIVE` / `ARCHIVED`), and generation metadata.
- `verificationsessions` (`github-verification-service`): repo metadata, commit SHA, verification verdict, generated questions, attempts used/remaining, and grading results.

---

## Kafka Topics & Serialization

Defined in `KafkaTopicConfig.java` (`partitions=3`, `replicas=1`) and each service's `topics.js`:

| Topic | Producer | Consumer |
| :--- | :--- | :--- |
| `roadmap.revision.requested` | Gateway | `revision-roadmap-service` |
| `roadmap.revision.completed` | `revision-roadmap-service` | Gateway (default `JacksonJsonDeserializer`, no type headers) |
| `roadmap.revision.requested.dlt` | `revision-roadmap-service` | Dead-letter topic |
| `github.verification.requested` | Gateway | `github-verification-service` |
| `github.verification.requested.dlt` | `github-verification-service` | Dead-letter topic |
| `github.verification.questions.generated` | `github-verification-service` | Gateway (`githubVerificationKafkaListenerContainerFactory`, `StringDeserializer`) |
| `github.verification.submission.requested` | Gateway | `github-verification-service` |
| `github.verification.submission.requested.dlt` | `github-verification-service` | Dead-letter topic |
| `github.verification.completed` | `github-verification-service` | Gateway (`githubVerificationKafkaListenerContainerFactory`, `StringDeserializer`) |

Gateway's producer sets `spring.json.add.type.headers=false` so Node.js consumers receive plain JSON.

---

## Tech Stack

| Layer | Versions / Packages |
| :--- | :--- |
| **Frontend** | React `19`, Vite `6.1`, React Router `7.1.5`, Tailwind CSS `4`, `@xyflow/react` `13`, `@dagrejs/dagre` `3.1.4`, `@monaco-editor/react` `4.7`, `lucide-react` `1.67`, Vitest `3.0.5`, ESLint `9.19` |
| **Gateway** | Java `21`, Spring Boot `4.1.2`, Spring Security + OAuth2 Client, Spring Data JPA, Spring Data Redis, Spring Kafka `4.2.0`, Flyway, JJWT `0.12.6`, SpringDoc OpenAPI `3.2.1`, Lombok |
| **Revision Service** | Node (`node:24-alpine` in Docker), CommonJS, Express `5.3`, Mongoose `9.13.1`, `openai` `7.76`, `kafkajs` `2.2.4`, `swagger-ui-express` `5.0.1` |
| **GitHub Service** | Node (`node:24-alpine` in Docker), ESM, Express `5.3`, `@octokit/rest` `22`, Mongoose `9.13.3`, `openai` `7.76`, `kafkajs` `2.2.4`, `swagger-jsdoc` `6.3`, `swagger-ui-express` `5.0.1` |
| **Code Runner** | Node (ESM), Express `5.3`, `dockerode` `5.0.1`, `tar-stream` `3.3`, `zod` `4.6.7` |
| **Infra** | PostgreSQL, MongoDB `7`, Redis `7-alpine`, Apache Kafka `3.9.0`, Kafka UI (`provectuslabs/kafka-ui:latest`) |

---

## Known Mismatches & Cleanup Items

- `Documentation/GeneralController.java` was moved out of `gateway/src/main/java/com/aiupskillingplatform/controllers/`, breaking `GET /api/health` (which `run.ps1` waits on).
- `SecurityConfig.java` reads `cors.allowed-origin-patterns`, whereas `application.properties` defines `cors.allowed-origins`.
- `gateway/src/main/resources/.env.example` lists `GITHUB_VERIFICATION_INTERNAL_SECRET`, whereas `application.properties` reads `GITHUB_VERIFICATION_SERVICE_INTERNAL_SECRET` (fallback: `INTERNAL_API_KEY`).
- `gateway/src/main/resources/.env.example` lists `OAUTH2_REDIRECT_URI`, whereas `GitHubOAuth2SuccessHandler.java` reads `app.oauth2.redirect-uri` (`APP_OAUTH2_REDIRECT_URI`).
- `services/revision-roadmap-service/.env.example` defines `PROMPT_VERSION=roadmap-v1`, while `src/services/aiService.js` hardcodes `ADAPTATION_PROMPT_VERSION = "milestone-adaptation-v2"`.
- `frontend/vite.config.js` hardcodes a `trycloudflare.com` proxy target with surrounding spaces.
- `GitHubVerificationClient.java` is dead/unused after the switch to Kafka.
- `roadmap-service/` at repo root contains only `node_modules/`.
- `gateway/src/main/java/.../controllers/CodeVerification/CodeVerificationController.java` is a `501` stub awaiting integration with `services/code-execution-engine`.

---

## Testing

```bash
# Gateway (11 Java test files)
cd gateway && ./mvnw test

# Frontend (12 Vitest files) + lint
cd frontend && npm test && npm run lint

# Revision Roadmap Service (2 Node test files)
cd services/revision-roadmap-service && npm test

# GitHub Verification Service (4 Node test files)
cd services/github-verification-service && npm test

# Code Execution Engine (1 Node test file)
cd services/code-execution-engine && npm test
```

Smoke scripts in `services/code-execution-engine/` (require Docker): `node docker-test.js` and `node test-java.js`.

---

## Additional Docs in Repo

- [Documentation/SystemDesign.md](../Documentation/SystemDesign.md)
- [Documentation/FeatureArchitectureGuide.md](../Documentation/FeatureArchitectureGuide.md)
- [Documentation/RATE_LIMITING.md](../Documentation/RATE_LIMITING.md)
- [Documentation/Gateway/AssessmentArchitecture.md](../Documentation/Gateway/AssessmentArchitecture.md)
- [Documentation/Gateway/IrtAssessment.md](../Documentation/Gateway/IrtAssessment.md)
- [Documentation/Gateway/ROADMAP_INTEGRATION_HANDOVER.md](../Documentation/Gateway/ROADMAP_INTEGRATION_HANDOVER.md)
- [services/revision-roadmap-service/Readme.md](../services/revision-roadmap-service/Readme.md)
- [services/revision-roadmap-service/documentation.md](../services/revision-roadmap-service/documentation.md)
- [services/github-verification-service/README.md](../services/github-verification-service/README.md)
- [services/code-execution-engine/README.md](../services/code-execution-engine/README.md)
- [frontend/README.md](../frontend/README.md)
