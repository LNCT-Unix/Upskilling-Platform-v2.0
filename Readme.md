<p align="center">
  <img src="frontend/src/assets/octobyte-logo.jpeg" alt="octoByte — AI Learning Platform" width="320" />
</p>

<h1 align="center">octoByte — AI Upskilling Platform (v2.0)</h1>

<p align="center">
  Map backend engineering skills as a prerequisite graph, test them with diagnostics and milestone quizzes, and verify real code from GitHub repositories.<br />
  When a quiz fails, an async <strong>AI</strong> service generates a targeted revision plan over <strong>Apache Kafka</strong>.
</p>

<p align="center">
  <a href="#what-it-does">What it does</a> ·
  <a href="#install">Install</a> ·
  <a href="#setup">Setup</a> ·
  <a href="#use-it">Use it</a> ·
  <a href="#troubleshooting">Troubleshooting</a> ·
  <a href="#reference">Reference</a> ·
  <a href="#good-to-know">Good to know</a> ·
  <a href="#more">More</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Java-21-007396?style=flat-square" alt="Java 21" />
  <img src="https://img.shields.io/badge/Spring%20Boot-4.1.2-6DB33F?style=flat-square" alt="Spring Boot 4.1.2" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-6-646CFF?style=flat-square" alt="Vite 6" />
  <img src="https://img.shields.io/badge/Node.js-24%20(Docker)-339933?style=flat-square" alt="Node.js 24 (Docker)" />
  <img src="https://img.shields.io/badge/Redis-7-DC382D?style=flat-square" alt="Redis 7" />
  <img src="https://img.shields.io/badge/Kafka-3.9.0-231F20?style=flat-square" alt="Kafka 3.9.0" />
  <img src="https://img.shields.io/badge/MongoDB-7-47A248?style=flat-square" alt="MongoDB 7" />
</p>

---

## What it does

- **Skill graph (`DAG`)**: Displays 33 seeded `backend-development` skills and 30 prerequisite edges as a **DAG** (Directed Acyclic Graph — a one-way graph with no loops).
- **Onboarding diagnostic**: Asks 12 questions across the `backend-development` track and unlocks skills you answer correctly.
- **Learning roadmap**: Organizes curated videos, docs, and courses into categories, steps, and topics with per-topic completion tracking.
- **Milestone and quick tests**: Runs 8-question milestone tests (`6/8` or `75%` to pass) and 5-question skill-graph quick tests.
- **Revision roadmaps**: Queues a Groq **LLM** (Large Language Model) recovery plan and checklist in MongoDB when a milestone attempt fails.
- **GitHub repository verification**: Links one repository per track (supports HTTPS and SSH URLs as well as branch names with slashes), reads up to 6 code files (max 8,000 characters), generates 3 mixed-format questions (`mcq`, `short_answer`, `coding`) with referenced file paths, and marks the skill `MASTERED` at a score of `70%` or higher (up to 3 same-session attempts).
- **Major project verification**: Assigns a random major project question after track completion and verifies the submitted GitHub repo asynchronously with the same verification pipeline.
- **Coding workspace**: Provides a Monaco Editor UI backed by 48 seeded backend coding questions mapped to roadmap topics.
- **Mentor module & AI authoring**: Supports mentor onboarding/profiles, student linking and progress monitoring, track/skill/category management, student track discovery & enrollment, and async Groq AI draft generation for skills and assessments over Kafka.
- **Auth and sessions**: Supports email/password signup (with email OTP verification and password reset), separate mentor login/signup, and GitHub **OAuth2** using HttpOnly **JWT** (JSON Web Token) cookies, rotating refresh tokens, multi-device session revocation, and **CSRF** (Cross-Site Request Forgery) protection.

---

## Install

### Shortest path (Docker for infra + microservices, local Gateway + Frontend)

1. Clone the repository and enter it:

```bash
git clone https://github.com/LNCT-Unix/Upskilling-Platform-v2.0.git
cd Upskilling-Platform-v2.0
```

2. Copy the env templates and fill in the values listed in [Setup](#setup):

```bash
cp gateway/src/main/resources/.env.example gateway/src/main/resources/.env
cp services/ai-service/.env.example services/ai-service/.env
cp services/github-verification-service/.env.example services/github-verification-service/.env
```

3. Start Redis, Kafka, Kafka UI, MongoDB, and both Node.js microservices:

```bash
docker compose up -d --build
```

4. Start the Spring Boot Gateway (Flyway runs migrations `V1`–`V44` on startup):

```bash
cd gateway
./mvnw spring-boot:run
```

On Windows PowerShell, run `.\mvnw.cmd spring-boot:run`.

5. In a new terminal, install and start the React frontend:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to `http://localhost:8080` by default (see [Setup](#setup)).

<details>
<summary>Alternative: run Node.js microservices directly without Docker builds</summary>

Start only the backing services in Docker:

```bash
docker compose up -d redis kafka kafka-ui mongodb
```

In `services/github-verification-service/.env`, change `MONGODB_URI` host from `mongodb` to `localhost`. Then start each service:

```bash
# Terminal 1 — ai-service (:3000)
cd services/ai-service
npm install
npm run dev

# Terminal 2 — github-verification-service (:3002)
cd services/github-verification-service
npm install
npm run dev
```

Optional standalone code runner (`:3003`, requires Docker daemon):

```bash
cd services/code-execution-engine
cp .env.example .env
npm install
npm run dev
```

</details>

<details>
<summary>Alternative: Windows all-in-one backend + Cloudflare tunnel (`run.ps1`)</summary>

Requires `docker`, `node`, `java`, and `cloudflared` in `PATH`, plus all three `.env` files configured.

```powershell
.\run.ps1
```

Optional flags:
- `-Test`: Checks `/api/health` through the generated `trycloudflare.com` URL and exits.
- `-StopDockerOnExit`: Stops Docker Compose containers when you press `Ctrl+C`.

> **Note:** `run.ps1` waits on `http://127.0.0.1:8080/api/health`. In the current working tree, `GeneralController.java` was moved to `Documentation/`, so that health check will time out until it is restored. See [Troubleshooting](#troubleshooting).

</details>

<details>
<summary>Alternative: build the Gateway Docker image (with embedded PostgreSQL)</summary>

`gateway/Dockerfile` builds the Spring Boot JAR and bundles PostgreSQL (`POSTGRES_DB=upskill2`, `POSTGRES_USER=postgres`, `POSTGRES_PASSWORD=postgres`) on port `8080`:

```bash
docker build -t octobyte-gateway ./gateway
docker run --rm -p 8080:8080 --env-file gateway/src/main/resources/.env octobyte-gateway
```

> **TODO:** Verify `docker-entrypoint.sh` env variable overrides when connecting this container to external Kafka, Redis, and microservices.

</details>

---

## Setup

### Prerequisites

| Tool | Version / Requirement | Needed for |
| :--- | :--- | :--- |
| **Java** | 21 (`pom.xml` `<java.version>21</java.version>`) | `gateway/` (Maven Wrapper included) |
| **Docker & Docker Compose** | Running daemon | Redis, Kafka, Kafka UI, MongoDB, Dockerized services, `code-execution-engine` |
| **Node.js & npm** | Node 24 in service Dockerfiles (`TODO:` confirm minimum local Node version) | `frontend/` and `services/*` |
| **PostgreSQL** | Local or hosted instance | `gateway/` database |
| **MongoDB** | Local or hosted, or use `docker-compose.yml` (`mongo:7`) | `ai-service`, `github-verification-service` |
| **Groq API key** | Required for AI features | Revision roadmaps & GitHub verification |
| **cloudflared** | Optional | `run.ps1` public tunnel |

### External services

- **PostgreSQL**: Create the database referenced by `DB_URL` (for example `ai_upskilling`). Flyway creates all tables and seed data automatically.
- **MongoDB**: Included in `docker-compose.yml` on port `27017`. Alternatively point `MONGODB_URI` to MongoDB Atlas.
- **Groq API**: Used via the OpenAI-compatible endpoint `https://api.groq.com/openai/v1` with default model `openai/gpt-oss-20b`.
- **GitHub OAuth2 App** *(optional)*: Required only for "Continue with GitHub" login. Callback URL must match Spring Security OAuth2 (`http://localhost:8080/login/oauth2/code/github`). Set `OAUTH2_REDIRECT_URI` to your frontend callback (`http://localhost:5173/oauth2/callback`).
- **GitHub token** *(optional)*: Raises GitHub REST API rate limits for `github-verification-service`.

### Environment variables

#### Gateway (`gateway/src/main/resources/.env`)

Loaded by `application.properties` via `spring.config.import=optional:classpath:.env[.properties]`.

| Variable | Default / Example | Required | Purpose |
| :--- | :--- | :--- | :--- |
| `SERVER_PORT` | `8080` | No | HTTP port |
| `DB_URL` | `jdbc:postgresql://localhost:5432/ai_upskilling` | Yes | PostgreSQL JDBC URL |
| `DB_USERNAME` | `postgres` | Yes | Database user |
| `DB_PASSWORD` | `change-me` | Yes | Database password |
| `JWT_SECRET` | — | Yes | Base64-encoded secret, at least 32 bytes for HS256 |
| `JWT_EXPIRATION_MS` | `864000000` (`.env.example`: `86400000`) | No | Access token lifetime in ms |
| `JWT_REFRESH_EXPIRATION_MS` | `2592000000` (30 days) | No | Refresh token lifetime (`jwt.refresh-expiration-ms`) |
| `DAG_MASTERY_THRESHOLD` | `0.75` | No | Mastery threshold for skill DAG |
| `GITHUB_CLIENT_ID` | `placeholder-github-client-id` | For OAuth2 | GitHub OAuth app client ID |
| `GITHUB_CLIENT_SECRET` | `placeholder-github-client-secret` | For OAuth2 | GitHub OAuth app secret |
| `OAUTH2_REDIRECT_URI` | `http://localhost:5173/oauth2/callback` | No | Frontend redirect after OAuth2 (see note below) |
| `CORS_ALLOWED_ORIGIN_PATTERNS` | `http://localhost:*,http://127.0.0.1:*,https://*.trycloudflare.com,...` | No | Allowed CORS origin patterns (also falls back to `CORS_ALLOWED_ORIGINS`) |
| `REDIS_HOST` | `localhost` | No | Redis host |
| `REDIS_PORT` | `6379` | No | Redis port |
| `KAFKA_BOOTSTRAP_SERVERS` | `localhost:9092` | No | Kafka broker address |
| `SPRING_MAIL_HOST` | `localhost` | For OTP emails | SMTP host for verification/reset OTP emails |
| `SPRING_MAIL_PORT` | `1025` | For OTP emails | SMTP port (e.g. Mailpit/MailHog locally) |
| `SPRING_MAIL_USERNAME` | empty | Optional | SMTP username |
| `SPRING_MAIL_PASSWORD` | empty | Optional | SMTP password |
| `APP_MAIL_FROM` | `no-reply@upskillingplatform.local` | No | Sender address for OTP emails |
| `INTERNAL_API_KEY` | `my-super-secret-internal-key` | Yes | Shared secret for internal microservices |
| `ROADMAP_SERVICE_BASE_URL` | `http://localhost:3000` | No | `ai-service` URL (legacy env var kept for compatibility) |
| `ROADMAP_SERVICE_INTERNAL_SECRET` | `my-super-secret-internal-key` | No | Secret sent to `ai-service` |
| `GITHUB_VERIFICATION_SERVICE_BASE_URL` | `http://localhost:3002` | No | `github-verification-service` URL |
| `GITHUB_VERIFICATION_SERVICE_INTERNAL_SECRET` | Falls back to `INTERNAL_API_KEY` | No | Secret read by `application.properties` (`.env.example` names it `GITHUB_VERIFICATION_INTERNAL_SECRET`) |

> **Config mismatches to watch:**
> - `gateway/src/main/resources/.env.example` sets `OAUTH2_REDIRECT_URI`, while `GitHubOAuth2SuccessHandler.java` reads `app.oauth2.redirect-uri` (Spring relaxed binding expects `APP_OAUTH2_REDIRECT_URI`).
> - If no local SMTP server is listening on `SPRING_MAIL_HOST:SPRING_MAIL_PORT` (default `localhost:1025`), email OTP verification and password reset emails will fail to send.
> - `frontend/vite.config.js` enables `resolve.preserveSymlinks: true`, which can break Vitest's `setupFiles` resolution if you run tests through a Windows junction or symlink path.

Generate a valid `JWT_SECRET` in PowerShell:

```powershell
[Convert]::ToBase64String((New-Object byte[] 48 | ForEach-Object { [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($_) }))
```

Or with OpenSSL:

```bash
openssl rand -base64 48
```

#### AI Service (`services/ai-service/.env`)

| Variable | Default / Example | Required | Purpose |
| :--- | :--- | :--- | :--- |
| `PORT` | `3000` | No | HTTP port |
| `INTERNAL_API_KEY` | `my-super-secret-internal-key` | Yes | Must match Gateway `x-internal-secret` |
| `MONGODB_URI` | `mongodb://localhost:27017/upskilling_roadmaps` | Yes | MongoDB connection string |
| `GROQ_API_KEY` | — | Yes | Groq API key |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | No | Groq model name |
| `GROQ_BASE_URL` | `https://api.groq.com/openai/v1` | No | OpenAI-compatible base URL |
| `PROMPT_VERSION` | `roadmap-v1` (in `.env.example`) | No | Prompt tag (code constant currently uses `milestone-adaptation-v2`) |
| `KAFKA_BROKERS` | `localhost:9092` | No | Overridden to `kafka:29092` inside `docker-compose.yml` |
| `KAFKA_CLIENT_ID` | `ai-service` | No | Kafka client ID |
| `KAFKA_GROUP_ID` | `revision-roadmap-group` | No | Kafka consumer group (kept for offset continuity) |
| `KAFKAJS_NO_PARTITIONER_WARNING` | `1` | No | Silences KafkaJS partitioner warning |

#### GitHub Verification Service (`services/github-verification-service/.env`)

| Variable | Default / Example | Required | Purpose |
| :--- | :--- | :--- | :--- |
| `PORT` | `3002` | No | HTTP port |
| `INTERNAL_API_KEY` | `my-super-secret-internal-key` | Yes | Must match Gateway `x-internal-secret` |
| `GITHUB_WEBHOOK_SECRET` | — | Optional | Used by webhook middleware (`verifyGithubWebhook.js`) |
| `MONGODB_URI` | `mongodb://mongodb:27017/github_verification` | Yes | Use `localhost` instead of `mongodb` when running outside Docker |
| `GROQ_API_KEY` | — | Yes | Groq API key |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | No | Question generation model |
| `GROQ_EVAL_MODEL` | `openai/gpt-oss-20b` | No | Answer grading model (falls back to `GROQ_MODEL`) |
| `GROQ_BASE_URL` | `https://api.groq.com/openai/v1` | No | OpenAI-compatible base URL |
| `GITHUB_TOKEN` | empty | No | Optional token to raise GitHub API rate limit |
| `KAFKA_BROKERS` | `localhost:9092` | No | Overridden to `kafka:29092` inside `docker-compose.yml` |
| `KAFKA_CLIENT_ID` | `github-verification-service` | No | Kafka client ID |
| `KAFKA_GROUP_ID` | `github-verification-group` | No | Kafka consumer group |
| `KAFKAJS_NO_PARTITIONER_WARNING` | `1` | No | Silences KafkaJS partitioner warning |

#### Code Execution Engine (`services/code-execution-engine/.env`, optional)

| Variable | Default / Example | Required | Purpose |
| :--- | :--- | :--- | :--- |
| `PORT` | `3003` | No | HTTP port |
| `INTERNAL_API_KEY` | `my-super-secret-internal-key` | Yes | Shared secret checked on `/api/*` |
| `DOCKER_SOCKET` | Auto (`//./pipe/docker_engine` on Windows, `/var/run/docker.sock` elsewhere) | No | Custom Docker socket path |
| `JAVA_DOCKER_IMAGE` | `eclipse-temurin:21-jdk` | No | Container image used to compile/run Java |

#### Frontend (`frontend/.env`, optional)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `/api` | API base URL (defaults to Vite dev proxy) |

---

## Use it

The examples below talk to the Gateway at `http://localhost:8080`. They store session and CSRF cookies in `cookies.txt`.

### 1. Register an account

`/api/auth/register` and `/api/auth/login` are exempt from CSRF checks.

```bash
curl -i -X POST http://localhost:8080/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "learner@example.com",
    "password": "password123",
    "fullName": "Alex Learner"
  }'
```

Response (`201 Created`):

```json
{
  "id": "00000000-0000-0000-0000-000000000000",
  "email": "learner@example.com",
  "fullName": "Alex Learner",
  "username": null,
  "role": "USER"
}
```

### 2. Log in and fetch a CSRF token

```bash
curl -c cookies.txt -X POST http://localhost:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "learner@example.com",
    "password": "password123"
  }'

curl -b cookies.txt -c cookies.txt http://localhost:8080/api/auth/csrf
```

Save the `XSRF-TOKEN` cookie value from `cookies.txt` for later `POST`, `PUT`, `PATCH`, and `DELETE` calls:

```bash
XSRF=$(awk '$6 == "XSRF-TOKEN" {print $7}' cookies.txt)
```

### 3. View the seeded `backend-development` skill graph

```bash
curl http://localhost:8080/api/tracks/10000000-0000-0000-0000-000000000001/graph
```

Response (`200 OK`, truncated):

```json
{
  "trackId": "10000000-0000-0000-0000-000000000001",
  "nodes": [
    {
      "id": "<uuid>",
      "name": "...",
      "slug": "variables-data-types",
      "difficultyLevel": "...",
      "sortOrder": 1,
      "categoryName": "...",
      "status": null,
      "masteryScore": null,
      "roadmapCategoryId": 1,
      "roadmapStepId": 1
    }
  ],
  "edges": [
    { "prerequisiteSkillId": "<uuid>", "dependentSkillId": "<uuid>" }
  ]
}
```

For personalized mastery status (`LOCKED` / `UNLOCKED` / `MASTERED`), call `GET /api/progress/tracks/10000000-0000-0000-0000-000000000001/graph` with `-b cookies.txt`.

### 4. Start, answer, and submit a milestone test

```bash
curl -b cookies.txt -X POST http://localhost:8080/api/milestones/start \
  -H "Content-Type: application/json" \
  -H "X-XSRF-TOKEN: $XSRF" \
  -d '{ "skillSlug": "variables-data-types" }'
```

Response (`200 OK`):

```json
{
  "attemptId": "<attempt-uuid>",
  "skillId": "<skill-uuid>",
  "skillSlug": "variables-data-types",
  "skillName": "...",
  "nodeId": null,
  "attemptNumber": 1,
  "totalQuestions": 8,
  "status": "IN_PROGRESS"
}
```

Save an answer (`A`, `B`, `C`, or `D`) and submit when all 8 are answered:

```bash
curl -b cookies.txt -X PATCH http://localhost:8080/api/milestones/<attempt-uuid>/answers/<question-uuid> \
  -H "Content-Type: application/json" \
  -H "X-XSRF-TOKEN: $XSRF" \
  -d '{ "selectedAnswer": "A" }'

curl -b cookies.txt -X POST http://localhost:8080/api/milestones/<attempt-uuid>/submit \
  -H "X-XSRF-TOKEN: $XSRF"
```

Response (`200 OK`):

```json
{
  "attemptId": "<attempt-uuid>",
  "status": "COMPLETED",
  "totalQuestions": 8,
  "correctAnswers": 6,
  "incorrectAnswers": 2,
  "score": 6,
  "passed": true
}
```

If `passed` is `false` (score under `6`), the Gateway publishes a revision request to Kafka automatically. You can also queue one explicitly with `POST /api/revision-roadmaps/milestone-failed`, then poll `GET /api/revision-roadmaps/status/{requestId}` and read plans from `GET /api/revision-roadmaps/me`.

### 5. Link a GitHub repo and run async code verification

```bash
curl -b cookies.txt -X POST http://localhost:8080/api/github/repository \
  -H "Content-Type: application/json" \
  -H "X-XSRF-TOKEN: $XSRF" \
  -d '{
    "track": "backend-development",
    "repoUrl": "https://github.com/<owner>/<repo>"
  }'

curl -b cookies.txt -X POST http://localhost:8080/api/github/verify/start \
  -H "Content-Type: application/json" \
  -H "X-XSRF-TOKEN: $XSRF" \
  -d '{
    "track": "backend-development",
    "skillSlug": "spring-framework-ioc"
  }'
```

Response (`202 Accepted`):

```json
{
  "success": true,
  "requestId": "<request-uuid>",
  "sessionId": null,
  "eventId": null,
  "status": "QUEUED",
  "kafkaSynced": false,
  "topicOrMilestone": "...",
  "skillSlug": "spring-framework-ioc",
  "updatedAt": "2026-12-22T00:00:00Z"
}
```

Poll `GET /api/github/verify/requests/<request-uuid>/status` until questions are generated, then submit answers via `POST /api/github/verify/<session-id>/submit` (`202 Accepted`) and poll `GET /api/github/verify/sessions/<session-id>/status`.

---

## Troubleshooting

### `401 Unauthorized` or proxy failures in the frontend
- **Cause:** The Gateway on `:8080` is not running, or `VITE_API_BASE_URL` in `frontend/.env` points to an unreachable host/tunnel.
- **Fix:** Ensure the Gateway is running on `http://localhost:8080` and verify `frontend/vite.config.js` proxies `/api` to `http://localhost:8080` (or update `VITE_API_BASE_URL` in `frontend/.env`).

### `403 Forbidden` on `POST`, `PUT`, `PATCH`, or `DELETE` requests
- **Cause:** Spring Security enforces `X-XSRF-TOKEN` on cookie-authenticated mutations (except `/api/auth/login` and `/api/auth/register`). `originValidationFilter` also rejects requests whose `Origin` or `Referer` does not match allowed CORS patterns.
- **Fix:** Call `GET /api/auth/csrf` first and send the `XSRF-TOKEN` cookie value in the `X-XSRF-TOKEN` header (or use a pure `Authorization: Bearer <token>` header without auth cookies).

### `run.ps1` times out waiting for `/api/health`
- **Cause:** `GeneralController.java` (which defines `GET /api/health`) is currently located at `Documentation/GeneralController.java` instead of `gateway/src/main/java/com/aiupskillingplatform/controllers/GeneralController.java`.
- **Fix:** Move `GeneralController.java` back into `gateway/src/main/java/com/aiupskillingplatform/controllers/` (or start services manually and check `GET /api/tracks/10000000-0000-0000-0000-000000000001/graph`).

### `500 Server misconfigured: INTERNAL_API_KEY missing` or `401 Unauthorized internal request`
- **Cause:** All three Node.js services require `INTERNAL_API_KEY` and verify the `x-internal-secret` header using constant-time comparison. Also note `.env.example` in `gateway/` uses `GITHUB_VERIFICATION_INTERNAL_SECRET`, while `application.properties` reads `GITHUB_VERIFICATION_SERVICE_INTERNAL_SECRET` (falling back to `INTERNAL_API_KEY`).
- **Fix:** Set matching `INTERNAL_API_KEY` values in `gateway/`, `services/ai-service/`, `services/github-verification-service/`, and (if used) `services/code-execution-engine/`.

### `github-verification-service` fails to connect to MongoDB locally
- **Cause:** `services/github-verification-service/.env.example` sets `MONGODB_URI=mongodb://mongodb:27017/github_verification`, which only resolves inside Docker Compose.
- **Fix:** Change `mongodb` to `localhost` in `.env` when running outside Docker.

### Custom frontend origin blocked by CORS
- **Cause:** The origin does not match `cors.allowed-origin-patterns` in `application.properties`.
- **Fix:** Set `CORS_ALLOWED_ORIGIN_PATTERNS` (or `CORS_ALLOWED_ORIGINS`) in the Gateway environment, or use one of the built-in defaults (`localhost`, `127.0.0.1`, `*.trycloudflare.com`, `*.ngrok-free.app`, `*.ngrok.app`, `*.ngrok.io`, `*.loca.lt`).

### Gateway fails on startup in `JwtService`
- **Cause:** `JwtService` decodes `JWT_SECRET` as Base64 and passes it to `Keys.hmacShaKeyFor(...)`, which requires at least 32 decoded bytes.
- **Fix:** Replace placeholder text in `JWT_SECRET` with a Base64-encoded 48-byte random value (see [Setup](#setup)).

### `POST /api/code-verification/verify` returns `501 Not Implemented`
- **Cause:** `CodeVerificationController` is a stub and is not yet wired to `services/code-execution-engine`.
- **Fix:** To execute Java code directly today, call `POST http://localhost:3003/api/execute` on `code-execution-engine` with header `x-internal-secret`.

### Async status endpoints return `404` after restarting the Gateway
- **Cause:** `GitHubVerificationStatusStore` and `RoadmapRevisionStatusStore` keep status maps in memory (`ConcurrentHashMap`, max 5,000 entries).
- **Fix:** Re-fetch persisted results from `GET /api/revision-roadmaps/me` (MongoDB). For GitHub sessions, call `GET /api/verify/by-request/{requestId}?userId=<uuid>` directly on `github-verification-service`.

### `code-execution-engine` `GET /health` returns `503` (`docker: disconnected`)
- **Cause:** Docker Desktop / daemon is stopped, or `DOCKER_SOCKET` points to the wrong socket.
- **Fix:** Start Docker. On Windows, if the default pipe fails, set `DOCKER_SOCKET=//./pipe/dockerDesktopLinuxEngine`.

---

## Reference

### Commands

| Area | Command | Purpose |
| :--- | :--- | :--- |
| Infra + Node services | `docker compose up -d --build` | Start Redis, Kafka, Kafka UI, MongoDB, roadmap & GitHub services |
| Gateway | `cd gateway && ./mvnw spring-boot:run` | Run Spring Boot API (`:8080`) |
| Gateway tests | `cd gateway && ./mvnw test` | Run JUnit tests (`24` test files) |
| Frontend | `cd frontend && npm run dev` | Run Vite dev server (`:5173`) |
| Frontend build | `cd frontend && npm run build` | Production Vite build |
| Frontend checks | `cd frontend && npm test && npm run lint` | Run Vitest (`18` test files) and ESLint |
| AI service | `cd services/ai-service && npm test` | Run Node test runner (`3` test files) |
| GitHub service | `cd services/github-verification-service && npm test` | Run Node test runner (`5` test files) |
| Code runner | `cd services/code-execution-engine && npm test` | Run Node test runner (`1` test file) |
| Windows launcher | `.\run.ps1 [-Test] [-StopDockerOnExit]` | Start stack + Cloudflare Quick Tunnel |

### Gateway endpoints (`http://localhost:8080`)

| Method | Path | Auth | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Currently moved to `Documentation/GeneralController.java` |
| `GET` | `/api/auth/csrf` | Public | Issues `XSRF-TOKEN` cookie |
| `POST` | `/api/auth/register` | Public | Creates `USER` account |
| `POST` | `/api/auth/login` | Public | Sets HttpOnly `access_token` & `refresh_token` cookies |
| `POST` | `/api/auth/verify-email` | Public | Verifies email with OTP code |
| `POST` | `/api/auth/resend-verification` | Public | Resends email verification OTP |
| `POST` | `/api/auth/password/forgot` | Public | Sends password reset OTP email |
| `POST` | `/api/auth/password/reset` | Public | Resets password using OTP |
| `POST` | `/api/auth/password/change` | Auth | Changes password for signed-in user |
| `POST` | `/api/auth/mentor/register` | Public | Registers a `MENTOR` account |
| `POST` | `/api/auth/mentor/login` | Public | Logs in a `MENTOR` account |
| `POST` | `/api/auth/refresh` | Refresh cookie | Rotates refresh token and issues new access cookie |
| `POST` | `/api/auth/logout` | Public | Revokes current session and clears cookies |
| `POST` | `/api/auth/logout-all` | Auth | Revokes all sessions for the user |
| `GET` | `/api/auth/me` | Auth | Returns current user |
| `GET` | `/api/auth/sessions` | Auth | Lists active sessions |
| `DELETE` | `/api/auth/sessions/{sessionId}` | Auth | Revokes one session |
| `GET` | `/oauth2/authorization/github` | Public | Starts GitHub OAuth2 login |
| `POST` | `/api/auth/oauth2/exchange` | Session + CSRF | Exchanges one-time OAuth2 code for cookies |
| `GET` | `/api/tracks/{trackId}/graph` | Public | Static skill DAG (Redis cached) |
| `GET` | `/api/progress/tracks/{trackId}/graph` | Auth | Skill DAG with user mastery |
| `GET` | `/api/skills/{skillId}/questions` | Auth | 5 active quick-test questions |
| `PATCH` | `/api/skills/{skillId}/unlock` | Auth | Unlocks a `LOCKED` skill |
| `GET` | `/api/tracks/{trackSlug}/assessment/start` | Auth | Starts 12-skill diagnostic (`?difficulty=`) |
| `POST` | `/api/tracks/{trackSlug}/assessment/answers` | Auth | Grades answer and advances diagnostic |
| `GET` | `/api/roadmaps/skills/{skillId}` | Public | Skill roadmap and ordered nodes |
| `GET` | `/api/roadmaps/nodes/{nodeId}` | Public | Single roadmap node |
| `GET` | `/api/roadmap?track=` | Auth | Full static roadmap (Redis cached) |
| `GET` | `/api/roadmap/progress?track=` | Auth | User's completed `topicKey` list |
| `PUT` | `/api/roadmap/progress/{topicKey}?track=` | Auth | Marks topic done or undone |
| `GET` | `/api/roadmap/topics/{topicKey}/resources?track=&type=` | Auth | Curated topic resources |
| `GET` | `/api/roadmap/questions?track=` | Auth | One coding question per topic |
| `POST` | `/api/milestones/start` | Auth | Starts or resumes 8-question milestone |
| `GET` | `/api/milestones/{attemptId}` | Auth | Fetches attempt questions & saved answers |
| `PATCH` | `/api/milestones/{attemptId}/answers/{questionId}` | Auth | Saves `A`–`D` answer |
| `POST` | `/api/milestones/{attemptId}/submit` | Auth | Grades attempt (`>= 6/8` passes) |
| `POST` | `/api/revision-roadmaps/milestone-failed` | Auth | Queues AI revision plan (`202 Accepted`) |
| `GET` | `/api/revision-roadmaps/status/{requestId}` | Auth | Polls revision generation status |
| `GET` | `/api/revision-roadmaps/me` | Auth | Lists user's MongoDB adaptations |
| `PATCH` | `/api/revision-roadmaps/{adaptationId}/checklist` | Auth | Toggles checklist item |
| `POST`/`GET`/`PUT`/`DELETE` | `/api/github/repository` | Auth | CRUD per-track repo (`GET /all` lists all) |
| `POST` | `/api/github/verify/start` | Auth | Queues repo verification (`202 Accepted`) |
| `POST` | `/api/github/verify/{sessionId}/submit` | Auth | Queues answer grading (`202 Accepted`) |
| `GET` | `/api/github/verify/requests/{requestId}/status` | Auth | Polls by `requestId` |
| `GET` | `/api/github/verify/sessions/{sessionId}/status` | Auth | Polls by `sessionId` |
| `GET` | `/api/github/verify/sessions` | Auth | Lists tracked verification sessions |
| `GET` | `/api/major-projects/random` | Auth | Returns a random major project question |
| `POST` | `/api/code-verification/verify` | Auth | Stub — returns `501 Not Implemented` |
| `GET` | `/api/student/tracks` | Auth | Lists published tracks for discovery |
| `POST` | `/api/tracks/{trackId}/enroll` | Auth | Enrolls student in a track |
| `POST` | `/api/mentor/join` | Auth | Connects a student to a mentor |
| `POST` | `/api/mentor/onboard` | `MENTOR` | Onboards mentor profile |
| `GET` | `/api/mentor/profile` | `MENTOR` | Returns mentor profile |
| `GET` | `/api/mentor/dashboard` | `MENTOR` | Mentor dashboard summary metrics |
| `GET` | `/api/mentor/categories` | `MENTOR` | Lists active skill categories |
| `GET` | `/api/mentor/students` | `MENTOR` | Lists connected students |
| `GET` | `/api/mentor/students/{studentId}/progress` | `MENTOR` | Detailed student progress (optional `?trackId=`) |
| `GET`/`POST` | `/api/mentor/tracks` | `MENTOR` | Lists or creates mentor-owned tracks |
| `POST` | `/api/mentor/tracks/{id}/publish` | `MENTOR` | Publishes a mentor track |
| `GET`/`POST` | `/api/mentor/tracks/{id}/skills` | `MENTOR` | Lists or adds skills in a track |
| `PUT`/`DELETE` | `/api/mentor/tracks/{id}/skills/{skillId}` | `MENTOR` | Updates or deletes a track skill |
| `PUT` | `/api/mentor/tracks/{id}/skills/{skillId}/prerequisites` | `MENTOR` | Updates skill prerequisite edges |
| `GET`/`POST` | `/api/mentor/tracks/{trackId}/skills/{skillId}/assessments` | `MENTOR` | Manages skill assessment questions |
| `POST` | `/api/mentor/tracks/{trackId}/skills/{skillId}/resources` | `MENTOR` | Adds learning resources to a skill |
| `POST` | `/api/mentor/tracks/{trackId}/ai/skills` | `MENTOR` | Queues AI skill draft generation over Kafka |
| `POST` | `/api/mentor/tracks/{trackId}/skills/{skillId}/ai/assessments` | `MENTOR` | Queues AI assessment draft generation over Kafka |
| `GET` | `/api/mentor/tracks/{trackId}/ai/draft` | `MENTOR` | Fetches latest AI draft for a track |
| `POST` | `/api/mentor/tracks/{trackId}/ai/draft/approve` | `MENTOR` | Approves and saves an AI draft |
| `GET` | `/api/mentor/tracks/{trackId}/students` | `MENTOR` | Lists students enrolled in a mentor track |

### Microservice endpoints & tooling

| Service | Base URL | Endpoints | Docs |
| :--- | :--- | :--- | :--- |
| `gateway` | `http://localhost:8080` | See table above | `/swagger-ui.html` |
| `ai-service` | `http://localhost:3000` | `GET /`, `GET /health`, `POST /api/roadmaps/milestone-failed`, `GET /api/roadmaps/adaptations/me`, `PATCH /api/roadmaps/adaptations/:adaptationId/checklist`, `POST /api/roadmaps/mentor/skills`, `POST /api/roadmaps/mentor/assessments` | `/api-docs` |
| `github-verification-service` | `http://localhost:3002` | `GET /`, `POST /api/verify/start`, `GET /api/verify/by-request/:requestId`, `GET /api/verify/:sessionId`, `POST /api/verify/:sessionId/submit` | `/api-docs` |
| `code-execution-engine` | `http://localhost:3003` | `GET /`, `GET /health`, `POST /api/execute` (Java 21 only) | — |
| Kafka UI | `http://localhost:8085` | Local topic & message browser | — |

All `/api/*` routes on the three Node.js microservices require the `x-internal-secret` header matching `INTERNAL_API_KEY`.

### Kafka topics

- `roadmap.revision.requested`, `roadmap.revision.completed`, `roadmap.revision.requested.dlt`
- `mentor.ai.requested`, `mentor.ai.completed`, `mentor.ai.requested.dlt`
- `github.verification.requested`, `github.verification.requested.dlt`, `github.verification.questions.generated`
- `github.verification.submission.requested`, `github.verification.submission.requested.dlt`, `github.verification.completed`

---

## Good to know

### Limitations

- `services/code-execution-engine` supports only `java` (`sourceCode` and `stdin` max 64 KB each, 10s compile timeout, 3s run timeout), requires the `eclipse-temurin:21-jdk` image locally, and is not called by the Gateway yet.
- `github-verification-service` sends at most **6 source files** / **8,000 characters** per repo snapshot to Groq.
- Gateway async status stores are in-memory (`5,000` entry cap, evicting oldest entries) and reset on restart.
- `FlywayConfig` runs `flyway.repair()` and sets `validateOnMigrate(false)`, alongside `spring.jpa.hibernate.ddl-auto=update`. Review before running against shared production databases.
- `services/ai-service` was previously named `services/revision-roadmap-service`. All Gateway contracts (`/api/roadmaps/*`, `ROADMAP_SERVICE_*`, Kafka topics, and `KAFKA_GROUP_ID`) remain unchanged.
- `GitHubVerificationClient.java` exists in `gateway/` but is unused; verification runs over Kafka.

### Security notes

- Replace the default `INTERNAL_API_KEY` (`my-super-secret-internal-key`) across all services and the Gateway before exposing any port.
- In `RateLimitProperties.java`, the default rules for auth, OTP, password reset, and GitHub verification endpoints are currently commented out (only 4 milestone/assessment/revision rules are active). Re-enable them before deploying outside local development.
- `app.cookie.secure` defaults to `false` for local HTTP. Set `APP_COOKIE_SECURE=true` behind HTTPS.
- `application.properties` enables `server.error.include-message=always`, `server.error.include-binding-errors=always`, and `logging.level.com.aiupskillingplatform=DEBUG`. Tighten these outside local development.
- `originValidationFilter` validates `Origin`/`Referer` headers for unsafe HTTP methods when `access_token` or `refresh_token` cookies are present.
- `code-execution-engine` runs untrusted Java in a container with `NetworkMode: "none"`, `ReadonlyRootfs: true`, `256 MB` RAM, `1` CPU, `PidsLimit: 64`, `CapDrop: ["ALL"]`, `no-new-privileges:true`, and a `64 MB` `/tmp` tmpfs.

---

## More

- Architecture, data model, and contributor internals: [docs/DEVELOPING.md](docs/DEVELOPING.md)
- Contributing guide: **TODO:** `CONTRIBUTING.md` does not exist in this repository yet.
- License: **TODO:** No `LICENSE` file exists at the repository root. Node.js `package.json` files list `"license": "ISC"`, while `gateway/pom.xml` leaves `<licenses>` empty.

---

## Maintainer

Maintained by Dev Sharma.
