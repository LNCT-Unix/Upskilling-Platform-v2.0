# octoByte — AI Upskilling Platform (v2.0)

An adaptive technical upskilling platform that maps learner proficiency across a structured **Skill Directed Acyclic Graph (DAG)**, evaluates knowledge through **onboarding diagnostic assessments** and **8-question skill milestone tests**, tracks skill mastery in PostgreSQL, and uses a **Node.js + Google Gemini + MongoDB** service (`roadmap-service`) for the learning roadmap, learner roadmap progress, and targeted **milestone-failure recovery plans**.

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

The platform connects a React 19 SPA (`frontend/`), a Spring Boot 4.1.2 Gateway (`gateway/`), PostgreSQL with Flyway (`V1`–`V29`), and an internal Node.js/Express 5 + MongoDB + Google Gemini service (`roadmap-service/`):

```mermaid
flowchart TB
    User(["Learner / Browser"])
    GH(["GitHub OAuth2 & Webhooks"])

    subgraph FE["Frontend — React 19 + Vite 6 + Tailwind v4 (:5173)"]
        Router["React Router v7\n/, /login, /signup, /oauth2/callback,\n/dashboard, /assessment, /skills,\n/roadmap, /profile, /github-connect,\n/milestone-assessment/:skillId"]
        Proxy["Vite Dev Proxy\n/api/* -> 127.0.0.1:8080"]
    end

    subgraph GW["Gateway API — Spring Boot 4.1.2 / Java 21 (:8080)"]
        Sec["Spring Security\nJWT Filter (HS256) + GitHub OAuth2 Client"]
        AuthCtrl["AuthController\n/api/auth/* & /oauth2/*"]
        GraphCtrl["SkillGraphController, SkillDependencyController,\nRoadmapController, SkillQuestionController"]
        AssessCtrl["AssessmentController\n/api/tracks/{trackSlug}/assessment/*"]
        RoadCtrl["RoadmapPageController & MilestoneController\n/api/roadmap/*, /api/milestones/*"]
        RevCtrl["RevisionRoadmapsController\n/api/revision-roadmaps/*"]
        HealthCtrl["GeneralController\n/api/health"]
    end

    subgraph RS["Roadmap Service — Node.js / Express 5 (:3000)"]
        IntAuth["verifyInternalAuth\n(x-internal-secret)"]
        AdaptCtrl["roadmap controllers\nroadmap page + adaptations"]
        WebhookCtrl["github.controller\nPOST /api/webhooks/github"]
        Gemini["@google/genai\n(gemini-2.5-flash)"]
    end

    subgraph DB["Data Stores"]
        PG[("PostgreSQL + Flyway\nusers, tracks, skills, skill_dependencies,\nquestions, milestone_*, github_accounts,\nlinked_repositories")]
        MG[("MongoDB (Mongoose)\nroadmaps, roadmap_progress,\nmilestone_adaptations")]
    end

    User --> Router
    Router --> Proxy
    Proxy --> Sec
    GH -. "OAuth2" .-> Sec
    GH -. "Webhook Push" .-> WebhookCtrl
    Sec --> AuthCtrl & GraphCtrl & AssessCtrl & RoadCtrl & RevCtrl & HealthCtrl
    AuthCtrl & GraphCtrl & AssessCtrl --> PG
    RoadCtrl -- "On milestone fail" --> IntAuth
    RevCtrl -- "x-internal-secret" --> IntAuth
    IntAuth --> AdaptCtrl
    AdaptCtrl --> Gemini
    AdaptCtrl --> MG
    RoadCtrl -- "roadmap page calls" --> IntAuth
```

---

## Repository Structure

```text
Upskilling-Platform-v2.0/
├── Readme.md
├── ROADMAP_INTEGRATION_HANDOVER.md     # Superseded initial integration handover (archived context)
├── package.json                        # Root mongoose dependency
├── run.ps1 & run.bat                   # Windows automated launcher (gateway + frontend + Cloudflare tunnels)
├── Documentation/
│   ├── Database/
│   │   └── database-er-diagram.png
│   ├── Frontend/
│   │   ├── Authentication Flowchart.png
│   │   └── flowFrontend.png
│   └── Gateway/
│       ├── AssessmentArchitecture.md
│       ├── Auth architectural flow.png
│       └── IrtAssessment.md
├── frontend/                           # React 19 + Vite 6 + Tailwind CSS v4 SPA
│   ├── vite.config.js                  # Proxies /api -> http://127.0.0.1:8080; Vitest jsdom config
│   ├── .env                            # Local Vite config (e.g. VITE_API_BASE_URL)
│   └── src/
│       ├── App.jsx                     # Lazy-loaded routes & AppLayout shell
│       ├── api/
│       │   ├── config.js               # API_BASE_URL (VITE_API_BASE_URL || "/api")
│       │   ├── auth.js                 # localStorage JWT ("token") & user ("user") helpers
│       │   └── skillQuestions.js       # Cached GET /api/skills/{id}/questions?limit=5 helper
│       ├── components/
│       │   ├── landing/Landing.jsx
│       │   ├── auth/{Login,Signup,OAuthCallback}.jsx
│       │   ├── layout/{AppLayout,Navbar}.jsx
│       │   ├── dashboard/Dashboard.jsx
│       │   ├── assessment/{Assessment,MilestoneAssessment}.jsx
│       │   ├── skillgraph/SkillGraph.jsx
│       │   ├── roadmap/{roadmap,roadmapData}.js(x)
│       │   ├── profile/profile.jsx
│       │   └── github/GitHubConnect.jsx
│       └── test/                       # Vitest + React Testing Library specs
├── gateway/                            # Java 21 + Spring Boot 4.1.2 REST Gateway
│   ├── pom.xml
│   ├── FRONTEND_GATEWAY_API_DOCS.md    # Authoritative Gateway REST API spec for frontend
│   └── src/
│       ├── main/java/com/aiupskillingplatform/
│       │   ├── config/                 # FlywayConfig, JacksonConfig, RequestLoggingFilter
│       │   ├── controllers/            # General, auth, dag, IrtAssessment, milestone, roadmap
│       │   ├── dto/                    # auth, dag, assessment, milestone, roadmap, revisionroadmaps
│       │   ├── entities/               # JPA entities (including GitHubAccount, LinkedRepository, Milestone*)
│       │   ├── enums/                  # Role (USER, ADMIN), UserStatus
│       │   ├── repositories/           # Spring Data JPA repositories
│       │   ├── security/               # SecurityConfig, JwtAuthenticationFilter, CustomUserDetailsService
│       │   └── services/               # auth (incl. GitHub OAuth2), dag, assessment, milestone, roadmap
│       ├── main/resources/
│       │   ├── application.properties
│       │   ├── .env.example
│       │   └── db/migration/           # Flyway SQL migrations V1 through V29
│       └── test/java/com/aiupskillingplatform/controllers/dag/ & services/dag/
└── roadmap-service/                    # Express 5 + Mongoose + Google Gemini microservice (:3000)
    ├── Readme.md
    ├── documentation.md                # Spring Boot <-> roadmap-service integration contract
    ├── package.json
    ├── .env.example
    ├── src/
    │   ├── app.js                      # Express app, /api/webhooks mount, /api internal auth, DB startup
    │   ├── config/db.js                # MongoDB connection helper
    │   ├── controllers/roadmapController.js
    │   ├── middlewares/{verifyInternalAuth,validateRoadmapRequest}.js
    │   ├── models/MilestoneAdaptation.js
    │   ├── routes/roadmapRoutes.js
    │   ├── services/aiService.js       # Gemini structured output + URL/checklist sanitization
    │   └── webhooks/github.{routes,controller,service}.js
    └── test/milestoneAdaptation.test.js
```

---

## Core Workflows & Diagrams

### 1. Authentication, GitHub OAuth2 & Frontend Routing

- **Email/Password Registration (`POST /api/auth/register`)**: Assigns `Role.USER` and `UserStatus.ACTIVE` with BCrypt (cost 12) password hashing.
- **Email/Password Login (`POST /api/auth/login`)**: Validates credentials (blocking passwordless GitHub accounts with a prompt to continue with GitHub) and issues a signed HS256 JWT (`jwt.expiration-ms`, default `864000000` ms / 10 days in `application.properties`, `86400000` ms / 24h in `.env.example`).
- **GitHub OAuth2 Login**: `GET /oauth2/authorization/github` delegates to `GitHubOAuth2UserService` (loads/creates user by `githubId` using primary verified GitHub email) and `GitHubOAuth2SuccessHandler` (stores a 120-second single-use exchange code in `HttpSession` and redirects to `/oauth2/callback?code=...`). `OAuthCallback.jsx` posts the code with `credentials: "include"` to `POST /api/auth/oauth2/exchange` to receive `{ accessToken, tokenType: "Bearer", user }`.
- **Frontend Session**: Stored in `localStorage` under keys `token` and `user` (`frontend/src/api/auth.js`) and sent via `Authorization: Bearer <token>`.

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
        Auth->>DB: findByEmail & verify BCrypt + ACTIVE
        Auth-->>UI: 200 OK { accessToken, tokenType: "Bearer", user }
    else GitHub OAuth2 Login
        Learner->>UI: Click "Continue with GitHub"
        UI->>API: GET /oauth2/authorization/github
        API->>Auth: GitHubOAuth2UserService.loadUser()
        Auth->>DB: findByGithubId / create User (github_id, Role.USER)
        Auth-->>UI: 302 Redirect -> /oauth2/callback?code=<uuid>
        UI->>API: POST /api/auth/oauth2/exchange { code } (with session cookie)
        API-->>UI: 200 OK { accessToken, tokenType: "Bearer", user }
    end

    UI->>UI: setAuthSession(token, user) in localStorage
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
        Skills -- "Take Assessment / Quick Test" --> Milestone["/milestone-assessment/:skillId"]
        Roadmap -- "Take Quiz" --> Milestone
        Assess -- "skillId/skill query param" --> Milestone
    end

    Wildcard["* (Unknown Route)"] -. "Navigate replace" .-> Root
```

---

### 2. Skill DAG Architecture & Topological Resolution

The `backend-development` track (`10000000-0000-0000-0000-000000000001`) is seeded via Flyway migrations (`V2`–`V5`) with **6 categories**, **33 active skills**, and **30 directed prerequisite edges**.

`SkillGraphService` validates that the track exists and is active, then computes a deterministic topological order using **Kahn's algorithm** backed by a `PriorityQueue` ordered by `(sortOrder, name)`.
- `GET /api/tracks/{trackId}/graph` (public): Returns `nodes` with `status: null` and `masteryScore: null`.
- `GET /api/progress/tracks/{trackId}/graph` (authenticated): Merges `user_skill_mastery` (`status` defaulting to `"LOCKED"`, `masteryScore` defaulting to `0.0`).
- `GET /api/dependencies/skills/{skillId}/prerequisites` (authenticated): Returns active prerequisite skills for a skill.
- `GET /api/skills/{skillId}/questions?limit=5` (authenticated): Returns up to `limit` active milestone questions (`id`, `questionText`, `options`, `difficulty`) for the Skill Graph quick-preview modal.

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

`AssessmentController` exposes `GET /api/tracks/{trackSlug}/assessment/start` and `POST /api/tracks/{trackSlug}/assessment/answers`. Although `/api/tracks/**` passes the Spring Security URL matcher, `AssessmentService.currentUser(auth)` enforces an authenticated user (`401 UNAUTHORIZED` for anonymous requests).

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
            Svc->>DB: unlockIfLocked(user, skill) -> status = "UNLOCKED"
        end
        Svc->>DB: buildStep(slugs, answeredIndex + 1, difficulty, user)
        Svc-->>UI: AnswerResultResponse { correct, correctAnswer, explanation, next }
    end

    Note over UI,Svc: When index >= 12, next.completed = true
```

> Detailed walkthroughs: [Documentation/Gateway/AssessmentArchitecture.md](Documentation/Gateway/AssessmentArchitecture.md) and [Documentation/Gateway/IrtAssessment.md](Documentation/Gateway/IrtAssessment.md).

---

### 4. Static Learning Roadmap, Milestone Tests & AI Recovery Flow

The learning roadmap curriculum, resources, and per-topic completion are now stored in MongoDB (`roadmaps` and `roadmap_progress`). The repeatable `npm run migrate:roadmap` command copies the existing PostgreSQL roadmap and progress into those collections. Skill DAGs and milestone attempts remain in PostgreSQL. When a learner completes a roadmap step or picks a skill from the Skill Graph, they take an **8-question Milestone Test** (`PASS_SCORE_THRESHOLD = 6` / `75%`):

```mermaid
flowchart LR
    UI["Frontend\n(Roadmap.jsx & MilestoneAssessment.jsx)"]
    GW["Gateway\n(RoadmapPageController, MilestoneController,\nRevisionRoadmapsController)"]
    PG[("PostgreSQL\nmilestone_*, user_skill_mastery")]
    RS["roadmap-service (:3000)\nverifyInternalAuth -> roadmapController"]
    Gem["Google Gemini\n(gemini-2.5-flash)"]
    MG[("MongoDB\nroadmaps, roadmap_progress,\nmilestone_adaptations")]

    UI -- "GET/PUT /api/roadmap*" --> GW --> RS --> MG
    UI -- "POST /api/milestones/start\nPATCH answers / POST submit" --> GW
    GW -- "Grade 8 questions" --> PG
    GW -- "score >= 6: UNLOCKED + mastery_score" --> PG
    GW -- "score < 6: POST /api/roadmaps/milestone-failed\n(user, score, missed questions)" --> RS
    RS --> Gem --> MG
    UI -- "GET /api/revision-roadmaps/me\nPATCH /api/revision-roadmaps/:id/checklist" --> GW --> RS --> MG
```

Additionally, `roadmap-service` exposes `POST /api/webhooks/github` (bypassing `verifyInternalAuth`) to receive raw JSON GitHub webhook events (`push`, etc.), and `V28__github_repo_tables.sql` adds `github_accounts` and `linked_repositories` in PostgreSQL for GitHub repository linking.

---

## Database Schema (PostgreSQL + MongoDB)

PostgreSQL schema and seed data are managed by Flyway migrations `V1` through `V29` in `gateway/src/main/resources/db/migration/` (with `spring.jpa.hibernate.ddl-auto=update` and `FlywayConfig` running `repair()` + `migrate()`). The roadmap page and its progress now run from MongoDB after the one-time import described in `roadmap-service/Readme.md`.

```mermaid
erDiagram
    users ||--o{ assessment_attempts : "starts"
    users ||--o{ user_skill_mastery : "tracks"
    users ||--o{ skill_dependencies : "created_by"
    users ||--o{ user_progress : "completes"
    users ||--o{ user_roadmap_progress : "tracks_node"
    users ||--o{ milestone_attempts : "attempts"
    users ||--o| github_accounts : "links"
    users ||--o{ linked_repositories : "owns"
    github_accounts ||--o{ linked_repositories : "contains"

    tracks ||--o{ skills : "contains"
    tracks ||--o{ assessment_attempts : "evaluated_in"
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
```

- **PostgreSQL Migration Summary (`V1`–`V29`)**:
  - `V1`–`V11`: Core users/tracks/categories/skills/dependencies/questions/mastery/attempts schema, `backend-development` seed (33 skills, 30 edges), question bank, `status`/`role`/`confidence_score`/`evidence_count` columns.
  - `V12`: `skill_roadmaps`, `roadmap_nodes`, `user_roadmap_progress`.
  - `V13`–`V20`: original SQL tables and seed data for the roadmap page (imported to MongoDB by `npm run migrate:roadmap`).
  - `V21`: `users.github_id` column and unique constraint.
  - `V22`–`V27`: `milestone_questions`, `milestone_attempts`, `milestone_attempt_questions` tables, seeded 8+ questions per skill across all 33 skills, and FK fixes.
  - `V28`: `github_accounts` and `linked_repositories` tables.
  - `V29`: scopes original roadmap categories to tracks.
- **MongoDB (`roadmap-service`)**:
  - `roadmaps` stores tracks, categories, steps, topics, and static resources; `roadmap_progress` stores per-user completion.
  - `milestone_adaptations` collection (`MilestoneAdaptation` schema): stores `userId`, `skillId`, `skillSlug`, `skillName`, `attemptId`, `requestId`, `score`, `totalQuestions`, `status` (`ACTIVE` / `ARCHIVED`), `percentComplete`, `summary`, `topics[]` (with alternative conceptual `resources[]`), `checklist[]`, and `generation` metadata.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 6, React Router DOM v7, Tailwind CSS v4, `@xyflow/react` v13, Lucide React, Vitest + Testing Library |
| **Gateway API** | Java 21, Spring Boot 4.1.2, Spring WebMVC, Spring Security + OAuth2 Client (GitHub), Spring Data JPA, JJWT `0.12.6`, Lombok |
| **Databases & Migrations** | PostgreSQL + Flyway (`V1`–`V29`), MongoDB (Atlas/local) |
| **Roadmap Service** | Node.js (CommonJS), Express 5.3, Mongoose 9.13, `@google/genai` 3.6 (`gemini-2.5-flash`), CORS, dotenv |

---

## API Reference

### Gateway (`http://localhost:8080`)

| Method | Endpoint | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Returns `"The server is live"` |
| `POST` | `/api/auth/register` | Public | Register a new user (`Role.USER`) |
| `POST` | `/api/auth/login` | Public | Authenticate user and return Bearer JWT |
| `GET` | `/oauth2/authorization/github` | Public | Start GitHub OAuth2 login flow |
| `POST` | `/api/auth/oauth2/exchange` | Public (Session) | Exchange one-time OAuth2 code for Bearer JWT |
| `GET` | `/api/tracks/{trackId}/graph` | Public | Topologically sorted static skill DAG |
| `GET` | `/api/progress/tracks/{trackId}/graph` | Authenticated (`JWT`) | Personalized skill DAG with user mastery |
| `GET` | `/api/dependencies/skills/{skillId}/prerequisites` | Authenticated (`JWT`) | List active prerequisite skills for a skill |
| `GET` | `/api/skills/{skillId}/questions` | Authenticated (`JWT`) | Fetch active milestone preview questions (`?limit=5`) |
| `GET` | `/api/tracks/{trackSlug}/assessment/start` | Authenticated (`JWT` in service) | Start 12-skill diagnostic (`?difficulty=BEGINNER\|MEDIUM\|HARD`) |
| `POST` | `/api/tracks/{trackSlug}/assessment/answers` | Authenticated (`JWT` in service) | Grade answer, unlock skill if correct, return next step |
| `GET` | `/api/roadmaps/skills/{skillId}` | Public | Get skill roadmap and ordered nodes |
| `GET` | `/api/roadmaps/nodes/{nodeId}` | Public | Get single skill roadmap node |
| `GET` | `/api/roadmap` | Authenticated (`JWT`) | Get full static roadmap (`categories` → `steps` → `topics`) |
| `GET` | `/api/roadmap/progress` | Authenticated (`JWT`) | Get user's completed roadmap `topicKey` list |
| `PUT` | `/api/roadmap/progress/{topicKey}` | Authenticated (`JWT`) | Mark a roadmap topic done or not done |
| `GET` | `/api/roadmap/topics/{topicKey}/resources` | Authenticated (`JWT`) | Get curated learning resources (`?type=all\|videos\|docs\|courses`) |
| `POST` | `/api/milestones/start` | Authenticated (`JWT`) | Start or resume an 8-question milestone attempt |
| `GET` | `/api/milestones/{attemptId}` | Authenticated (`JWT`) | Fetch milestone attempt questions & saved answers |
| `PATCH` | `/api/milestones/{attemptId}/answers/{questionId}` | Authenticated (`JWT`) | Save answer (`A`–`D`) for a milestone question |
| `POST` | `/api/milestones/{attemptId}/submit` | Authenticated (`JWT`) | Grade milestone attempt; unlocks skill or triggers AI recovery |
| `POST` | `/api/revision-roadmaps/milestone-failed` | Authenticated (`JWT`) | Generate or idempotently fetch AI revision plan for failed attempt |
| `GET` | `/api/revision-roadmaps/me` | Authenticated (`JWT`) | Fetch user's AI milestone-failure adaptations |
| `PATCH` | `/api/revision-roadmaps/{adaptationId}/checklist` | Authenticated (`JWT`) | Toggle checklist item and recalculate `percentComplete` |

> Full request/response schemas and TypeScript examples: [gateway/FRONTEND_GATEWAY_API_DOCS.md](gateway/FRONTEND_GATEWAY_API_DOCS.md).

### Roadmap Service (`http://localhost:3000`)

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Health check (`"Hello World"`) |
| `POST` | `/api/webhooks/github` | Public (raw JSON) | GitHub webhook receiver (logs `x-github-event` / `push` events) |
| `POST` | `/api/roadmaps/milestone-failed` | `x-internal-secret` | Generate targeted Gemini recovery plan & checklist in MongoDB |
| `GET` | `/api/roadmaps/adaptations/me` | `x-internal-secret` | Fetch `ACTIVE` (or all) milestone adaptations for `userId` |
| `PATCH` | `/api/roadmaps/adaptations/:adaptationId/checklist` | `x-internal-secret` | Toggle checklist item & recalculate `percentComplete` |

> Full internal contract: [roadmap-service/documentation.md](roadmap-service/documentation.md).

---

## Local Setup & Running

### Prerequisites
- **Java 21** (Maven Wrapper included in `gateway/`)
- **PostgreSQL** (local or Neon)
- **MongoDB** (local or MongoDB Atlas)
- **Node.js** (v18+ recommended) and **npm**
- **Google Gemini API Key** (for `roadmap-service` milestone recovery plans)

### 1. Roadmap Service (`roadmap-service/`)

```bash
cd roadmap-service
cp .env.example .env
# Set MONGODB_URI, GEMINI_API_KEY, GEMINI_MODEL (default gemini-2.5-flash), INTERNAL_API_KEY
npm install
npm run dev   # or: npm start
```
Runs on `http://localhost:3000`.

### 2. Database & Gateway (`gateway/`)

1. Copy `gateway/src/main/resources/.env.example` to `gateway/src/main/resources/.env` and configure:
   - `SERVER_PORT=8080`
   - `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`
   - `JWT_SECRET` (Base64-encoded, >= 32 bytes for HS256), `JWT_EXPIRATION_MS=86400000`
   - `CORS_ALLOWED_ORIGINS=http://localhost:*,http://127.0.0.1:*`
   - `DAG_MASTERY_THRESHOLD=0.75`
   - `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` (required for GitHub OAuth2)
   - Optional overrides: `ROADMAP_SERVICE_BASE_URL` (default `http://localhost:3000`), `INTERNAL_API_KEY` (must match `roadmap-service/.env`), `app.oauth2.redirect-uri` (default `http://localhost:5173/oauth2/callback`)
2. Start the Spring Boot gateway (Flyway automatically runs `V1`–`V29` on startup):
   ```bash
   cd gateway
   ./mvnw spring-boot:run    # Windows PowerShell: .\mvnw.cmd spring-boot:run
   ```

### 3. Frontend (`frontend/`)

```bash
cd frontend
npm install
# Optional: set VITE_API_BASE_URL in frontend/.env (defaults to Vite proxy "/api" -> 127.0.0.1:8080)
npm run dev
```
Open `http://localhost:5173`.

### 4. Automated Windows Tunnel Launcher (`run.ps1` / `run.bat`)

On Windows with `cloudflared` installed, `run.bat` / `run.ps1` starts the Spring Boot gateway, creates Cloudflare tunnels for backend and frontend, updates `frontend/.env` with `VITE_API_BASE_URL=<backend-tunnel>/api`, and starts Vite (`.\run.ps1 -Test` verifies tunnel health). Note: start `roadmap-service` separately if testing AI milestone recovery.

---

## Testing

- **Gateway unit/controller tests**:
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
- **Roadmap service tests**:
  ```bash
  cd roadmap-service
  node --test test/milestoneAdaptation.test.js
  ```

---

## Related Documentation

- [Gateway API Documentation (Frontend Team)](gateway/FRONTEND_GATEWAY_API_DOCS.md)
- [Assessment Architecture Flowchart](Documentation/Gateway/AssessmentArchitecture.md)
- [IRT Diagnostic Assessment Spec](Documentation/Gateway/IrtAssessment.md)
- [Roadmap Service README](roadmap-service/Readme.md)
- [Roadmap Service Integration Guide](roadmap-service/documentation.md)
- [Frontend README](frontend/README.md)
- [Legacy Roadmap Integration Handover (Superseded)](ROADMAP_INTEGRATION_HANDOVER.md)
