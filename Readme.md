# octoByte — AI Upskilling Platform (v2.0)

An adaptive technical upskilling platform that maps learner proficiency across a structured **Skill Directed Acyclic Graph (DAG)**, evaluates knowledge through **onboarding diagnostic assessments**, **8-question skill milestone tests**, and **coding practice workspaces**, verifies learner codebases via **GitHub repository analysis**, tracks progress in **PostgreSQL** (`V1`–`V35`), caches static structures in **Redis**, and orchestrates **Node.js + Groq LLM + MongoDB** microservices (`services/`) over **HTTP** and **Apache Kafka**.

---

## Table of Contents

- [System Architecture](#system-architecture)
- [Repository Structure](#repository-structure)
- [Core Workflows & Diagrams](#core-workflows--diagrams)
  - [1. Authentication, GitHub OAuth2 & Frontend Routing](#1-authentication-github-oauth2--frontend-routing)
  - [2. Skill DAG Architecture & Topological Resolution](#2-skill-dag-architecture--topological-resolution)
  - [3. Onboarding Diagnostic Assessment Flow](#3-onboarding-diagnostic-assessment-flow)
  - [4. Static Learning Roadmap, Milestone Tests & AI Recovery Flow](#4-static-learning-roadmap-milestone-tests--ai-recovery-flow)
- [Database Schema (PostgreSQL + MongoDB)](#database-schema-postgresql--mongodb)
- [Tech Stack](#tech-stack)
- [API Reference](#api-reference)
- [Local Setup & Running](#local-setup--running)
- [Testing](#testing)
- [Related Documentation](#related-documentation)

---

## System Architecture

> Full Sprint 3 architecture details, subsystem breakdowns, and remaining hardening targets: [Documentation/SystemDesign.md](Documentation/SystemDesign.md).

The platform connects a React 19 SPA (`frontend/`), a Spring Boot 4.1.2 Gateway (`gateway/`), PostgreSQL with Flyway (`V1`–`V35`), Redis 7 (`:6379`), Apache Kafka 3.9.0 (`:9092`), and internal Node.js/Express 5 microservices under `services/` (`revision-roadmap-service`, `github-verification-service`, and the scaffolded `code-execution-engine`):

```mermaid
flowchart TB
    User(["Learner / Browser"])
    GH(["GitHub OAuth2 & Public Repos API"])
    Groq(["Groq LLM\n(openai/gpt-oss-20b)"])

    subgraph FE["Frontend — React 19 + Vite 6 + Tailwind v4 (:5173)"]
        Router["React Router v7\n/, /login, /signup, /oauth2/callback,\n/dashboard, /assessment, /skills,\n/roadmap, /profile, /github-connect,\n/milestone-assessment/:skillId,\n/coding-workspace/:skillId"]
        Proxy["Vite Dev Proxy\n/api/* -> 127.0.0.1:8080\n(HttpOnly Cookies + XSRF-TOKEN)"]
    end

    subgraph GW["Gateway API — Spring Boot 4.1.2 / Java 21 (:8080)"]
        Sec["Spring Security\nJwtAuthenticationFilter + CSRF + GitHub OAuth2"]
        AuthCtrl["AuthController + UserSessionService\n/api/auth/* (register, login, refresh, logout, sessions)"]
        GraphCtrl["SkillGraphController, RoadmapController,\nSkillQuestionController, AssessmentController"]
        RoadCtrl["RoadmapPageController & MilestoneController\n/api/roadmap/*, /api/milestones/*"]
        RevCtrl["RevisionRoadmapsController\n/api/revision-roadmaps/* (202 Accepted + Polling)"]
        GHCtrl["GitHubRepositoryController & GitHubVerificationController\n/api/github/repository, /api/github/verify/*"]
        CodeCtrl["CodeVerificationController\n/api/code-verification/verify (501 Scaffolded)"]
    end

    subgraph INFRA["Caching & Event Bus (docker-compose.yml)"]
        Redis[("Redis 7 (:6379)\nSkill Graph, Roadmap Structure,\nUser Auth Cache")]
        Kafka[["Apache Kafka 3.9.0 (:9092)\n+ Kafka UI (:8085)"]]
    end

    subgraph SVC["Internal Microservices (services/)"]
        RevSvc["revision-roadmap-service (:3000)\nExpress 5 + x-internal-secret + Kafka"]
        GHVerSvc["github-verification-service (:3002)\nExpress 5 + Octokit + x-internal-secret + Kafka"]
        CodeExec["code-execution-engine (Scaffolded)\nTypeScript + dockerode (Java 21 Sandbox)"]
    end

    subgraph DB["Data Stores"]
        PG[("PostgreSQL + Flyway (V1–V35)\nusers, user_sessions, tracks, skills,\nskill_dependencies, questions, milestone_*,\ncategories/steps/topics/resources,\ncoding_questions, user_track_repositories")]
        MG[("MongoDB (Mongoose)\nmilestone_adaptations,\nverificationsessions")]
    end

    User <--> Router <--> Proxy <--> Sec
    GH <-. "OAuth2 Login" .-> Sec
    Sec <--> AuthCtrl & GraphCtrl & RoadCtrl & RevCtrl & GHCtrl & CodeCtrl

    Sec <-. "Auth Cache (Read / Evict)" .-> Redis
    GraphCtrl & RoadCtrl <-. "Graph & Roadmap Cache\n(Read / Populate)" .-> Redis
    AuthCtrl & GraphCtrl & RoadCtrl & GHCtrl <--> PG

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

## Repository Structure

```text
Upskilling-Platform-v2.0/
├── Readme.md
├── docker-compose.yml                    # Redis 7 (:6379), Apache Kafka 3.9.0 (:9092), Kafka UI (:8085)
├── run.ps1                               # Starts Docker (Redis/Kafka), services, Gateway, and Cloudflare tunnel
├── Documentation/
│   ├── SystemDesign.md                   # Updated Sprint 3 System Design & architecture diagrams
│   ├── FeatureArchitectureGuide.md
│   ├── Database/database-er-diagram.png
│   ├── Frontend/
│   │   ├── Authentication Flowchart.png
│   │   └── flowFrontend.png
│   └── Gateway/
│       ├── AssessmentArchitecture.md
│       ├── Auth architectural flow.png
│       ├── IrtAssessment.md
│       └── ROADMAP_INTEGRATION_HANDOVER.md
├── frontend/                             # React 19 + Vite 6 + Tailwind CSS v4 SPA
│   ├── vite.config.js                    # Proxies /api -> http://127.0.0.1:8080; Vitest jsdom config
│   └── src/
│       ├── App.jsx                       # Lazy-loaded routes & AppLayout shell
│       ├── api/                          # config.js, auth.js (HttpOnly cookies + CSRF + auto-refresh)
│       ├── components/                   # landing, auth, layout, dashboard, assessment, skillgraph, roadmap, coding, profile, github
│       ├── services/codingService.js
│       ├── pages/legal/                  # PrivacyPolicy, TermsOfService, CookiePolicy
│       └── test/                         # Vitest + React Testing Library specs
├── gateway/                              # Java 21 + Spring Boot 4.1.2 REST Gateway
│   ├── pom.xml
│   ├── Dockerfile & docker-entrypoint.sh
│   └── src/
│       ├── main/java/com/aiupskillingplatform/
│       │   ├── config/                   # CacheConfig (Redis), KafkaConfig, OpenApiConfig, FlywayConfig, JacksonConfig
│       │   ├── controllers/              # auth, CodeVerification, dag, github, IrtAssessment, milestone, roadmap
│       │   ├── dto/                      # auth, codeverification, dag, assessment, github, milestone, roadmap, revisionroadmaps
│       │   ├── entities/                 # JPA entities (incl. UserSession, GitHubRepository, CodingQuestion, Milestone*)
│       │   ├── enums/                    # Role (USER, ADMIN), UserStatus, Difficulty
│       │   ├── repositories/             # Spring Data JPA repositories
│       │   ├── security/                 # SecurityConfig, JwtAuthenticationFilter, CachedUserLookupService
│       │   └── services/                 # auth (incl. UserSessionService), CodeVerification, dag, github, assessment, milestone, roadmap
│       ├── main/resources/
│       │   ├── application.properties
│       │   ├── .env.example
│       │   └── db/migration/             # Flyway SQL migrations V1 through V35
│       └── test/java/com/aiupskillingplatform/
└── services/
    ├── revision-roadmap-service/         # Express 5 + Mongoose + Groq + Kafka (:3000)
    ├── github-verification-service/      # Express 5 + Octokit + Mongoose + Groq + Kafka (:3002)
    └── code-execution-engine/            # TypeScript + Express 5 + dockerode Java sandbox (scaffolded)
```

---

## Core Workflows & Diagrams

### 1. Authentication, GitHub OAuth2 & Frontend Routing

- **Email/Password Registration (`POST /api/auth/register`)**: Normalizes email, assigns `Role.USER` and `UserStatus.ACTIVE` with BCrypt (cost 12) password hashing, uses `saveAndFlush()` + `DataIntegrityViolationException` handling to safely reject concurrent duplicate-email signups with `409 Conflict`, and evicts `user-auth` Redis cache.
- **Email/Password Login (`POST /api/auth/login`)**: Validates credentials (blocking passwordless GitHub accounts with a prompt to continue with GitHub), creates a `user_sessions` record (`V34`), and sets HttpOnly `access_token` and rotating `refresh_token` cookies (`path=/api/auth/refresh`).
- **GitHub OAuth2 Login**: `GET /oauth2/authorization/github` delegates to `GitHubOAuth2UserService` and `GitHubOAuth2SuccessHandler` (stores a 120-second single-use exchange code in `HttpSession` and redirects to `/oauth2/callback?code=...`). `OAuthCallback.jsx` posts the code with `credentials: "include"` to `POST /api/auth/oauth2/exchange` to receive HttpOnly session cookies and `{ id, email, fullName, username, role }`.
- **Frontend Session & Auto-Refresh (`frontend/src/api/auth.js`)**: Auth tokens reside exclusively in HttpOnly cookies (non-sensitive display `user` profile metadata is cached in `localStorage`). Mutating requests automatically fetch/attach `X-XSRF-TOKEN` (`GET /api/auth/csrf`), and `401` responses trigger deduplicated `POST /api/auth/refresh` token rotation. Supports `/api/auth/sessions`, `/api/auth/logout`, and `/api/auth/logout-all`.

```mermaid
sequenceDiagram
    actor Learner
    participant UI as React SPA (/login, /oauth2/callback)
    participant API as Gateway SecurityFilterChain
    participant Auth as AuthService / GitHubOAuth2
    participant DB as PostgreSQL (users)

    alt Email & Password Login
        Learner->>UI: Submit email + password
        UI->>API: POST /api/auth/login
        API->>Auth: login(LoginRequest)
        Auth->>DB: findByEmail, verify BCrypt + ACTIVE & create user_sessions row
        Auth-->>UI: 200 OK (Set-Cookie: access_token, refresh_token) + UserResponse
    else GitHub OAuth2 Login
        Learner->>UI: Click "Continue with GitHub"
        UI->>API: GET /oauth2/authorization/github
        API->>Auth: GitHubOAuth2UserService.loadUser()
        Auth->>DB: findByGithubId / create User (github_id, Role.USER)
        Auth-->>UI: 302 Redirect -> /oauth2/callback?code=<uuid>
        UI->>API: POST /api/auth/oauth2/exchange { code } (with session cookie + XSRF-TOKEN)
        API-->>UI: 200 OK (Set-Cookie: access_token, refresh_token) + UserResponse
    end

    UI->>UI: setAuthSession(null, user) in localStorage (display metadata only)
    UI->>Learner: Navigate to /dashboard
```

#### Frontend Route Map

```mermaid
flowchart LR
    Root["/ (Landing)"] --> Login["/login"]
    Root --> Signup["/signup"]
    Signup --> Login
    Login -- "GitHub OAuth" --> OAuthCB["/oauth2/callback"]
    OAuthCB --> Dash
    Login --> Dash["/dashboard"]

    subgraph Shell["AppLayout (Shared Navbar)"]
        Dash --> Assess["/assessment"]
        Dash --> Skills["/skills (SkillGraph)"]
        Dash --> Roadmap["/roadmap"]
        Dash --> Profile["/profile"]
        Dash --> GHConn["/github-connect"]
        Skills -- "Take Quick Test" --> Milestone["/milestone-assessment/:skillId\n(or /MilestoneAssessment)"]
        Roadmap -- "Take Quiz" --> Milestone
        Assess -- "skillId/skill query param" --> Milestone
        Dash --> Legal["/privacy-policy, /terms-of-service,\n/cookie-policy"]
    end

    Roadmap -- "Take Test" --> Coding["/coding-workspace/:skillId\n(Full-Screen CodingWorkspace)"]
    Wildcard["* (Unknown Route)"] -. "Navigate replace" .-> Root
```

---

### 2. Skill DAG Architecture & Topological Resolution

The `backend-development` track (`10000000-0000-0000-0000-000000000001`) is seeded via Flyway migrations (`V2`–`V5`) with **6 categories**, **33 active skills**, and **30 directed prerequisite edges**.

`SkillGraphService` validates that the track exists and is active, then computes a deterministic topological order using **Kahn's algorithm** backed by a `PriorityQueue` ordered by `(sortOrder, name)`.
- `GET /api/tracks/{trackId}/graph` (public, Redis-cached): Returns `nodes` with `status: null` and `masteryScore: null`.
- `GET /api/progress/tracks/{trackId}/graph` (authenticated): Merges `user_skill_mastery` (`status` defaulting to `"LOCKED"`, `masteryScore` defaulting to `0.0`).
- `GET /api/skills/{skillId}/questions` (authenticated): Returns 5 active milestone questions (`id`, `questionText`, `options`, `correctAnswer`, `difficulty`) for the Skill Graph Quick Test flow (`PATCH /api/skills/{skillId}/unlock` unlocks on pass).

```mermaid
flowchart TD
    Req["GET /api/tracks/{trackId}/graph\nor GET /api/progress/tracks/{trackId}/graph"] --> Val["validateTrack(trackId)"]
    Val -- "Missing / Inactive" --> Err404["404 Not Found"]
    Val -- "Active" --> Load["Load active skills & track dependencies"]
    Load --> InDeg["Compute inDegree & adjacencyList"]
    InDeg --> PQ["Seed PriorityQueue (inDegree == 0)\nsorted by sortOrder, name"]
    PQ --> Loop{"Queue empty?"}
    Loop -- "No" --> Poll["Poll skill -> append to ordered list\ndecrement dependent inDegrees"]
    Poll --> Enq["Enqueue dependents reaching inDegree == 0"]
    Enq --> Loop
    Loop -- "Yes" --> Cycle{"ordered.size() == skills.size()?"}
    Cycle -- "No" --> ErrCycle["IllegalStateException: Cycle detected"]
    Cycle -- "Yes" --> DTO["Map SkillGraphNodeDTO[] & active SkillGraphEdgeDTO[]\nReturn 200 OK SkillGraphResponseDTO"]
```

---

### 3. Onboarding Diagnostic Assessment Flow

`AssessmentController` exposes `GET /api/tracks/{trackSlug}/assessment/start` and `POST /api/tracks/{trackSlug}/assessment/answers`. `SecurityConfig` permits only `/api/tracks/*/graph`, so `/api/tracks/{trackSlug}/assessment/**` requires an authenticated session (`401 UNAUTHORIZED` otherwise).

For `backend-development`, the assessment evaluates a curated **12-skill sequence**:
`variables-data-types` → `classes-objects` → `list-set-map` → `relational-database-concepts` → `how-internet-works` → `spring-framework-ioc` → `operators-expressions` → `encapsulation` → `hashmap-internals` → `sql-fundamentals` → `client-server-architecture` → `dependency-injection-spring-beans`

```mermaid
sequenceDiagram
    actor Learner
    participant UI as Assessment.jsx
    participant Ctrl as AssessmentController
    participant Svc as AssessmentService
    participant DB as PostgreSQL

    Learner->>UI: Click "Start Test"
    UI->>Ctrl: GET /api/tracks/backend-development/assessment/start?difficulty=BEGINNER
    Ctrl->>Svc: start(trackSlug, difficulty, auth)
    Svc->>Svc: Validate trackSlug & resolve currentUser(auth)
    Svc->>DB: Load skill[0] & pickQuestion(skill, difficulty) + statusFor(user, skill)
    Svc-->>UI: AssessmentStepResponse (question 1 of 12)

    loop For each question
        Learner->>UI: Select answer option
        UI->>Ctrl: POST /api/tracks/backend-development/assessment/answers
        Ctrl->>Svc: submitAnswer(trackSlug, req, auth)
        Svc->>DB: Lookup Question & linked Skill
        Svc->>Svc: Grade answer (case-insensitive trim match)
        alt Answer is correct
            Svc->>Svc: skillQuestionService.unlockSkill(user, skill) -> status = "UNLOCKED"
        end
        Svc->>Svc: normalizeDifficulty(currentDifficulty, correct)
        Svc->>DB: buildStep(slugs, answeredIndex + 1, nextDifficulty, user)
        Svc-->>UI: AnswerResultResponse { correct, correctAnswer, explanation, next }
    end

    Note over UI,Svc: When index >= 12, next.completed = true
```

> Detailed walkthroughs: [Documentation/Gateway/AssessmentArchitecture.md](Documentation/Gateway/AssessmentArchitecture.md) and [Documentation/Gateway/IrtAssessment.md](Documentation/Gateway/IrtAssessment.md).

---

### 4. Static Learning Roadmap, Milestone Tests & Async AI Recovery Flow

The learning roadmap curriculum (`categories`, `steps` linked 1:1 to `skills` via `V30`, `topics`, `resources`) and per-topic completion (`user_progress`) are stored in PostgreSQL (`V20`, `V29`–`V30`) and cached in Redis (`12h` TTL). When a learner completes a roadmap step or picks a skill from the Skill Graph, they take an **8-question Milestone Test** (`PASS_SCORE_THRESHOLD = 6` / `75%`). On failure, the Gateway publishes a revision request over **Apache Kafka** (`roadmap.revision.requested`), which `services/revision-roadmap-service` (`:3000`) consumes to generate a targeted **Groq LLM** recovery plan stored in MongoDB (`milestone_adaptations`), emitting `roadmap.revision.completed` back to the Gateway:

```mermaid
flowchart LR
    UI["Frontend\n(roadmap.jsx, MilestoneAssessment.jsx)"]
    GW["Gateway\n(RoadmapPageController, MilestoneController,\nRevisionRoadmapsController)"]
    PG[("PostgreSQL\ncategories/steps/topics/resources,\nuser_progress, milestone_*, user_skill_mastery")]
    K[["Apache Kafka\nroadmap.revision.requested / .completed / .dlt"]]
    RS["services/revision-roadmap-service (:3000)\nKafka Consumer/Producer + verifyInternalAuth"]
    Groq["Groq LLM\n(openai/gpt-oss-20b)"]
    MG[("MongoDB\nmilestone_adaptations")]

    UI <-- "GET/PUT /api/roadmap*" --> GW <--> PG
    UI <-- "POST /api/milestones/start\nPATCH answers / POST submit" --> GW
    GW <-- "Grade 8 questions\nscore >= 6: UNLOCKED + mastery_score" --> PG
    UI <-- "POST /api/revision-roadmaps/milestone-failed\n(202 Accepted + requestId)" --> GW
    GW -- "Publish event" --> K -- "Consume request" --> RS
    RS <--> Groq
    RS <--> MG
    RS -- "Emit completion" --> K -- "Consume completion" --> GW
    UI <-- "GET /status/:requestId, /me\nPATCH /:id/checklist" --> GW <-. "x-internal-secret" .-> RS
```

### 5. GitHub Verification & Coding Workspace Flows

- **GitHub Repository Verification (`services/github-verification-service`, `:3002`):** Learners link one repository per track in `user_track_repositories` (`V33`) via `/api/github/repository`. `GitHubVerificationController` (`/api/github/verify/start`, `/{sessionId}/submit`, `/sessions`, `/sessions/{sessionId}/status`) proxies to `github-verification-service`, which extracts up to 10 code files (max 20,000 chars) via Octokit, verifies relevance & grades 3 code-grounded questions using Groq (up to 3 attempts), persists `verificationsessions` in MongoDB, and emits `github.verification.completed` over Kafka back to `GitHubVerificationKafkaConsumer` (which updates `user_skill_mastery` to `MASTERED` when passed).
- **Coding Practice Workspace:** `V31`–`V32` seed 48 backend coding questions mapped to roadmap topics via `coding_question_topics` (`GET /api/roadmap/questions`), rendered in `/coding-workspace/:skillId` (`@monaco-editor/react`). `services/code-execution-engine` implements `executeJava()` (`java.executor.ts`) using `dockerode` + `eclipse-temurin:21-jdk` without an Express server yet, while `POST /api/code-verification/verify` (`CodeVerificationController`) returns `501 Not Implemented`.

---

## Database Schema (PostgreSQL + MongoDB)

PostgreSQL schema and seed data are managed by Flyway migrations `V1` through `V35` in `gateway/src/main/resources/db/migration/` (with `spring.jpa.hibernate.ddl-auto=update` and `FlywayConfig` running `repair()` + `migrate()`).

```mermaid
erDiagram
    users ||--o{ user_sessions : "authenticates"
    users ||--o{ assessment_attempts : "starts"
    users ||--o{ user_skill_mastery : "tracks"
    users ||--o{ skill_dependencies : "created_by"
    users ||--o{ user_progress : "completes"
    users ||--o{ user_roadmap_progress : "tracks_node"
    users ||--o{ milestone_attempts : "attempts"
    users ||--o{ user_track_repositories : "links_repo"

    tracks ||--o{ skills : "contains"
    tracks ||--o{ categories : "organizes"
    tracks ||--o{ assessment_attempts : "evaluated_in"
    tracks ||--o{ user_track_repositories : "scoped_to"
    skill_categories ||--o{ skills : "groups"

    skills ||--o{ skill_dependencies : "prerequisite / dependent"
    skills ||--o{ user_skill_mastery : "mastered_by"
    skills ||--o{ question_skills : "tagged_with"
    skills ||--o{ skill_roadmaps : "has"
    skills ||--o{ milestone_questions : "tested_by"
    skills ||--o{ milestone_attempts : "assessed_in"

    questions ||--o{ question_skills : "maps_to"
    questions ||--o{ assessment_responses : "answered_in"
    assessment_attempts ||--o{ assessment_responses : "records"

    skill_roadmaps ||--o{ roadmap_nodes : "contains"
    roadmap_nodes ||--o{ user_roadmap_progress : "tracked_in"
    roadmap_nodes ||--o{ milestone_questions : "tags"

    milestone_attempts ||--o{ milestone_attempt_questions : "assigns"
    milestone_questions ||--o{ milestone_attempt_questions : "included_in"

    categories ||--o{ steps : "groups"
    steps ||--o{ topics : "contains"
    topics ||--o{ resources : "has"
    topics ||--o{ user_progress : "marked_in"
    topics ||--o{ coding_question_topics : "maps"
    coding_questions ||--o{ coding_question_topics : "tagged_with"
```

- **PostgreSQL Migration Summary (`V1`–`V35`)**:
  - `V1`–`V11`: Core users/tracks/categories/skills/dependencies/questions/mastery/attempts schema, `backend-development` seed (33 skills, 30 edges), question bank, `status`/`role`/`confidence_score`/`evidence_count` columns.
  - `V12`: `skill_roadmaps`, `roadmap_nodes`, `user_roadmap_progress`.
  - `V13`–`V20`: `categories`, `steps`, `topics`, `resources`, `user_progress` tables and curated resources across all 6 categories.
  - `V21`: `users.github_id` column and unique constraint.
  - `V22`–`V27`: `milestone_questions`, `milestone_attempts`, `milestone_attempt_questions` tables, seeded 8+ questions per skill across all 33 skills, and FK fixes.
  - `V28`–`V30`: Initial GitHub repo tables (`V28`, later replaced by `V33`), track linkage on roadmap categories (`V29`), and 1:1 `steps.skill_id` linkage (`V30`).
  - `V31`–`V32`: `coding_questions` table with 48 seeded backend coding problems mapped to roadmap topics.
  - `V33`: Unified `user_track_repositories` table (dropping `linked_repositories` and `github_repositories`, while `github_accounts` from `V28` remains).
  - `V34`–`V35`: `user_sessions` table for multi-device refresh token rotation (`V34`) and question difficulty parameter type alignment (`V35`).
- **MongoDB (`services/revision-roadmap-service` & `services/github-verification-service`)**:
  - `milestone_adaptations`: stores `userId`, `skillId`, `skillSlug`, `skillName`, `attemptId`, `requestId`, `score`, `totalQuestions`, `status` (`ACTIVE` / `ARCHIVED`), `percentComplete`, `summary`, `topics[]`, `checklist[]`, and `generation` metadata.
  - `verificationsessions`: stores GitHub repo verification results, code-grounded questions, and graded answers.
- **Redis 7 (`CacheConfig`)**:
  - Caches `static-skill-graph`, `skill-graph-topo`, `skill-graph-edges` (6h TTL), `roadmap-structure` (12h TTL), and `user-auth` (5m TTL).

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 6, React Router DOM v7, Tailwind CSS v4, `@xyflow/react` v13, `@dagrejs/dagre`, `@monaco-editor/react`, Lucide React, Vitest + Testing Library |
| **Gateway API** | Java 21, Spring Boot 4.1.2, Spring WebMVC, Spring Security + OAuth2 Client (GitHub), Spring Data JPA, Spring Data Redis, Spring Kafka 4.2.0, JJWT `0.12.6`, SpringDoc OpenAPI `3.2.1`, Lombok |
| **Infrastructure & Stores** | PostgreSQL + Flyway (`V1`–`V35`), MongoDB, Redis 7 (`:6379`), Apache Kafka 3.9.0 (`:9092`) + Kafka UI (`:8085`) |
| **Microservices (`services/`)** | `revision-roadmap-service` (Express 5, Mongoose, `openai` SDK / Groq `openai/gpt-oss-20b`, `kafkajs`), `github-verification-service` (Express 5, `@octokit/rest`, Mongoose, Groq, `kafkajs`), `code-execution-engine` (TypeScript, Express 5, `dockerode` — scaffolded) |

---

## API Reference

### Gateway (`http://localhost:8080`)

| Method | Endpoint | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Returns `"The server is live"` |
| `GET` | `/api/auth/csrf` | Public | Issue `XSRF-TOKEN` cookie for CSRF protection |
| `POST` | `/api/auth/register` | Public | Register a new user (`Role.USER`, conflict-safe email check) |
| `POST` | `/api/auth/login` | Public | Authenticate user and set HttpOnly `access_token` + `refresh_token` cookies |
| `POST` | `/api/auth/refresh` | Public (Refresh Cookie) | Rotate `refresh_token` and issue fresh `access_token` cookie |
| `POST` | `/api/auth/logout` | Public (Cookie / CSRF) | Revoke current session and clear `access_token` & `refresh_token` cookies |
| `POST` | `/api/auth/logout-all` | Authenticated | Revoke all user sessions and clear cookies |
| `GET` | `/api/auth/me` | Authenticated | Return current authenticated `UserResponse` |
| `GET` | `/api/auth/sessions` | Authenticated | List active sessions (`SessionResponse[]`) for the user |
| `DELETE` | `/api/auth/sessions/{sessionId}` | Authenticated | Revoke a specific user session |
| `GET` | `/oauth2/authorization/github` | Public | Start GitHub OAuth2 login flow |
| `POST` | `/api/auth/oauth2/exchange` | Public (Session + CSRF) | Exchange one-time OAuth2 code for HttpOnly session cookies |
| `GET` | `/api/tracks/{trackId}/graph` | Public | Topologically sorted static skill DAG (Redis cached) |
| `GET` | `/api/progress/tracks/{trackId}/graph` | Authenticated | Personalized skill DAG with user mastery |
| `GET` | `/api/skills/{skillId}/questions` | Authenticated | Fetch 5 active milestone questions (`id`, `questionText`, `options`, `correctAnswer`, `difficulty`) |
| `PATCH` | `/api/skills/{skillId}/unlock` | Authenticated | Unlock a `LOCKED` skill to `UNLOCKED` in `user_skill_mastery` |
| `GET` | `/api/tracks/{trackSlug}/assessment/start` | Authenticated | Start 12-skill diagnostic (`?difficulty=BEGINNER\|MEDIUM\|HARD`) |
| `POST` | `/api/tracks/{trackSlug}/assessment/answers` | Authenticated | Grade answer, unlock skill if correct, adapt difficulty, return next step |
| `GET` | `/api/roadmaps/skills/{skillId}` | Public | Get skill roadmap and ordered nodes |
| `GET` | `/api/roadmaps/nodes/{nodeId}` | Public | Get single skill roadmap node |
| `GET` | `/api/roadmap` | Authenticated (`JWT`) | Get full static roadmap (`categories` → `steps` → `topics`, Redis cached) |
| `GET` | `/api/roadmap/progress` | Authenticated (`JWT`) | Get user's completed roadmap `topicKey` list |
| `PUT` | `/api/roadmap/progress/{topicKey}` | Authenticated (`JWT`) | Mark a roadmap topic done or not done |
| `GET` | `/api/roadmap/topics/{topicKey}/resources` | Authenticated (`JWT`) | Get curated learning resources (`?type=all\|videos\|docs\|courses`) |
| `GET` | `/api/roadmap/questions` | Authenticated (`JWT`) | Get 1 coding question per roadmap topic (`?track=...`) |
| `POST` | `/api/milestones/start` | Authenticated (`JWT`) | Start or resume an 8-question milestone attempt |
| `GET` | `/api/milestones/{attemptId}` | Authenticated (`JWT`) | Fetch milestone attempt questions & saved answers |
| `PATCH` | `/api/milestones/{attemptId}/answers/{questionId}` | Authenticated (`JWT`) | Save answer (`A`–`D`) for a milestone question |
| `POST` | `/api/milestones/{attemptId}/submit` | Authenticated (`JWT`) | Grade milestone attempt; unlocks skill or triggers AI recovery |
| `POST` | `/api/revision-roadmaps/milestone-failed` | Authenticated (`JWT`) | Queue async AI revision plan via Kafka (`202 Accepted`) |
| `GET` | `/api/revision-roadmaps/status/{requestId}` | Authenticated (`JWT`) | Poll async revision-roadmap generation status |
| `GET` | `/api/revision-roadmaps/me` | Authenticated (`JWT`) | Fetch user's AI milestone-failure adaptations |
| `PATCH` | `/api/revision-roadmaps/{adaptationId}/checklist` | Authenticated (`JWT`) | Toggle checklist item and recalculate `percentComplete` |
| `POST` / `GET` / `PUT` / `DELETE` | `/api/github/repository` | Authenticated (`JWT`) | Manage per-user, per-track GitHub repository (`GET /all` lists all) |
| `POST` | `/api/github/verify/start` & `/{sessionId}/submit` | Authenticated | Start repo verification & submit answers |
| `GET` | `/api/github/verify/sessions` & `/sessions/{sessionId}/status` | Authenticated | List tracked verification sessions or check single session status |
| `POST` | `/api/code-verification/verify` | Authenticated (`JWT`) | Scaffolded endpoint for code validation (`501 Not Implemented`) |

> Interactive Swagger UI is available on Gateway (`/swagger-ui.html`), `revision-roadmap-service` (`http://localhost:3000/api-docs`), and `github-verification-service` (`http://localhost:3002/api-docs`).

### Revision Roadmap Service (`http://localhost:3000`)

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Health check (`"Hello World"`) |
| `POST` | `/api/roadmaps/milestone-failed` | `x-internal-secret` | Generate targeted Groq recovery plan & checklist in MongoDB |
| `GET` | `/api/roadmaps/adaptations/me` | `x-internal-secret` | Fetch `ACTIVE` (or all) milestone adaptations for `userId` |
| `PATCH` | `/api/roadmaps/adaptations/:adaptationId/checklist` | `x-internal-secret` | Toggle checklist item & recalculate `percentComplete` |

> Full internal contract: [services/revision-roadmap-service/documentation.md](services/revision-roadmap-service/documentation.md).

### GitHub Verification Service (`http://localhost:3002`)

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Health check (`{ status: "ok", service: "github-verification-service" }`) |
| `POST` | `/api/verify/start` | `x-internal-secret` | Fetch public repo via Octokit, verify code with Groq, and generate 3 questions |
| `GET` | `/api/verify/by-request/:requestId` & `/:sessionId` | `x-internal-secret` | Fetch verification session by `requestId` or `sessionId` (`?userId=<uuid>`) |
| `POST` | `/api/verify/:sessionId/submit` | `x-internal-secret` | Evaluate answers (up to 3 attempts), persist in MongoDB, and emit `github.verification.completed` |

> Full contract: [services/github-verification-service/README.md](services/github-verification-service/README.md).

---

## Local Setup & Running

### Prerequisites
- **Java 21** (Maven Wrapper included in `gateway/`)
- **Docker & Docker Compose** (for Redis 7, Apache Kafka 3.9.0, and Kafka UI)
- **PostgreSQL** (local or Neon) and **MongoDB** (local or MongoDB Atlas)
- **Node.js** (v18+ recommended) and **npm**
- **Groq API Key** (for `revision-roadmap-service` and `github-verification-service`)

### 1. Infrastructure (Redis + Kafka)
```bash
docker compose up -d
```
Starts Redis (`:6379`), Apache Kafka (`:9092`), and Kafka UI (`http://localhost:8085`).

### 2. Microservices (`services/`)

```bash
# Revision Roadmap Service (:3000)
cd services/revision-roadmap-service
cp .env.example .env
# Set MONGODB_URI, GROQ_API_KEY, GROQ_MODEL (openai/gpt-oss-20b), INTERNAL_API_KEY, KAFKA_BROKERS=localhost:9092
npm install
npm run dev

# GitHub Verification Service (:3002)
cd ../github-verification-service
cp .env.example .env
# Set MONGODB_URI, GROQ_API_KEY, INTERNAL_API_KEY, KAFKA_BROKERS=localhost:9092
npm install
npm run dev
```

### 3. Database & Gateway (`gateway/`)

1. Copy `gateway/src/main/resources/.env.example` to `gateway/src/main/resources/.env` and configure `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `JWT_SECRET`, `CORS_ALLOWED_ORIGINS`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `INTERNAL_API_KEY`, `GITHUB_VERIFICATION_SERVICE_BASE_URL`, `GITHUB_VERIFICATION_INTERNAL_SECRET`, `REDIS_HOST`, `REDIS_PORT`, and `KAFKA_BOOTSTRAP_SERVERS=localhost:9092`.
2. Start the Spring Boot gateway (Flyway automatically runs `V1`–`V35` on startup):
   ```bash
   cd gateway
   ./mvnw spring-boot:run    # Windows PowerShell: .\mvnw.cmd spring-boot:run
   ```

### 4. Frontend (`frontend/`)

```bash
cd frontend
npm install
# Optional: set VITE_API_BASE_URL in frontend/.env (defaults to Vite proxy "/api" -> 127.0.0.1:8080)
npm run dev
```
Open `http://localhost:5173`.

### 5. All-in-One Backend + Tunnel Launcher (`run.ps1`, Windows)

Once `.env` files are configured for `gateway/`, `services/revision-roadmap-service/`, and `services/github-verification-service/`, run the PowerShell launcher from the repository root:

```powershell
.\run.ps1
```

This starts Docker Compose (Redis + Kafka + Kafka UI), both Node.js microservices, the Spring Boot Gateway (`:8080`), and a `cloudflared` Quick Tunnel to the Gateway, printing the final public `https://*.trycloudflare.com` URL (also saved to `.logs/gateway-tunnel-url.txt`). Optional flags: `-Test` (verifies `/api/health` over the tunnel and exits) and `-StopDockerOnExit`.

---

## Testing

- **Gateway unit/controller/integration tests**:
  ```bash
  cd gateway
  ./mvnw test              # Windows PowerShell: .\mvnw.cmd test
  ```
- **Frontend tests & lint**:
  ```bash
  cd frontend
  npm test
  npm run lint
  ```
- **Revision roadmap service tests**:
  ```bash
  cd services/revision-roadmap-service
  npm test
  ```
- **GitHub verification service tests**:
  ```bash
  cd services/github-verification-service
  npm test
  ```
- **Code execution engine smoke scripts** *(optional, requires Docker)*:
  ```bash
  cd services/code-execution-engine
  npx tsx docker-test.ts
  npx tsx test-java.ts
  ```

---

## Related Documentation

- [Updated System Design (Sprint 3)](Documentation/SystemDesign.md)
- [Feature Architecture Guide](Documentation/FeatureArchitectureGuide.md)
- [Assessment Architecture Flowchart](Documentation/Gateway/AssessmentArchitecture.md)
- [IRT Diagnostic Assessment Spec](Documentation/Gateway/IrtAssessment.md)
- [Revision Roadmap Service README](services/revision-roadmap-service/Readme.md)
- [Revision Roadmap Service Integration Guide](services/revision-roadmap-service/documentation.md)
- [GitHub Verification Service README](services/github-verification-service/README.md)
- [Code Execution Engine README](services/code-execution-engine/README.md)
- [Frontend README](frontend/README.md)
- [Legacy Roadmap Integration Handover (Superseded)](Documentation/Gateway/ROADMAP_INTEGRATION_HANDOVER.md)
