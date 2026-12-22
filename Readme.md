# octoByte — AI Upskilling Platform (v2.0)

Map backend engineering skills as a prerequisite graph, test them with diagnostics and milestone quizzes, and verify real code from GitHub repositories.
When a quiz fails, an async **AI** service generates a targeted revision plan over **Apache Kafka**.

[Demo](#demo) · [What it does](#what-it-does) · [Install](#install) · [Setup](#setup) · [Use it](#use-it) · [Troubleshooting](#troubleshooting) · [Reference](#reference) · [Good to know](#good-to-know) · [More](#more)

![Java 21](https://img.shields.io/badge/Java-21-007396)
![Spring Boot 4.1.2](https://img.shields.io/badge/Spring%20Boot-4.1.2-6DB33F)
![React 19](https://img.shields.io/badge/React-19-61DAFB)
![Vite 6](https://img.shields.io/badge/Vite-6-646CFF)
![Node.js](https://img.shields.io/badge/Node.js-24%20(Docker)-339933)
![Redis 7](https://img.shields.io/badge/Redis-7-DC382D)
![Apache Kafka 3.9.0](https://img.shields.io/badge/Kafka-3.9.0-231F20)
![MongoDB 7](https://img.shields.io/badge/MongoDB-7-47A248)

---

## Demo

> **TODO:** Add a GIF or screenshots of the running web app with a one-line caption (skill graph, roadmap, milestone quiz, and GitHub verification flow). No UI screenshots exist in this repository yet.

---

## What it does

- **Skill graph (`DAG`)**: Displays 33 seeded `backend-development` skills and 30 prerequisite edges as a **DAG** (Directed Acyclic Graph — a one-way graph with no loops).
- **Onboarding diagnostic**: Asks 12 questions across the `backend-development` track and unlocks skills you answer correctly.
- **Learning roadmap**: Organizes curated videos, docs, and courses into categories, steps, and topics with per-topic completion tracking.
- **Milestone and quick tests**: Runs 8-question milestone tests (`6/8` or `75%` to pass) and 5-question skill-graph quick tests.
- **Revision roadmaps**: Queues a Groq **LLM** (Large Language Model) recovery plan and checklist in MongoDB when a milestone attempt fails.
- **GitHub repository verification**: Links one repository per track, reads up to 6 code files (max 8,000 characters), asks 3 short-answer questions, and marks the skill `MASTERED` at a score of `70%` or higher (up to 3 attempts).
- **Coding workspace**: Provides a Monaco Editor UI backed by 48 seeded backend coding questions mapped to roadmap topics.
- **Auth and sessions**: Supports email/password signup and GitHub **OAuth2** using HttpOnly **JWT** (JSON Web Token) cookies, rotating refresh tokens, multi-device session revocation, and **CSRF** (Cross-Site Request Forgery) protection.

### What it is NOT for

- **Not a live code judge yet**: `POST /api/code-verification/verify` returns `501 Not Implemented`. The sandboxed Java runner in `services/code-execution-engine` is standalone and not connected to the Gateway.
- **Not a preloaded multi-track catalog**: **Flyway** (database migration tool) seeds only `backend-development`. Adding new tracks requires a `MENTOR` or `ADMIN` call to `POST /api/mentor/tracks`.
- **Not for private GitHub repos by default**: `github-verification-service` fetches public repositories via **Octokit** (GitHub API client). Setting `GITHUB_TOKEN` only raises API rate limits.
- **Not ready for multi-instance production as-is**: Async verification and revision statuses are stored in Gateway memory (max 5,000 entries). See [Good to know](#good-to-know).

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
cp services/revision-roadmap-service/.env.example services/revision-roadmap-service/.env
cp services/github-verification-service/.env.example services/github-verification-service/.env
```

3. Start Redis, Kafka, Kafka UI, MongoDB, and both Node.js microservices:

```bash
docker compose up -d --build
```

4. Start the Spring Boot Gateway (Flyway runs migrations `V1`–`V35` on startup):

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

Open `http://localhost:5173`. Before testing API calls through Vite, check the proxy note in [Setup](#setup).

<details>
<summary>Alternative: run Node.js microservices directly without Docker builds</summary>

Start only the backing services in Docker:

```bash
docker compose up -d redis kafka kafka-ui mongodb
```

In `services/github-verification-service/.env`, change `MONGODB_URI` host from `mongodb` to `localhost`. Then start each service:

```bash
# Terminal 1 — revision-roadmap-service (:3000)
cd services/revision-roadmap-service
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
| **MongoDB** | Local or hosted, or use `docker-compose.yml` (`mongo:7`) | `revision-roadmap-service`, `github-verification-service` |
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
| `CORS_ALLOWED_ORIGINS` | `http://localhost:*,http://127.0.0.1:*` | No | Declared in `application.properties` (see mismatch below) |
| `REDIS_HOST` | `localhost` | No | Redis host |
| `REDIS_PORT` | `6379` | No | Redis port |
| `KAFKA_BOOTSTRAP_SERVERS` | `localhost:9092` | No | Kafka broker address |
| `INTERNAL_API_KEY` | `my-super-secret-internal-key` | Yes | Shared secret for internal microservices |
| `ROADMAP_SERVICE_BASE_URL` | `http://localhost:3000` | No | `revision-roadmap-service` URL |
| `ROADMAP_SERVICE_INTERNAL_SECRET` | `my-super-secret-internal-key` | No | Secret sent to `revision-roadmap-service` |
| `GITHUB_VERIFICATION_SERVICE_BASE_URL` | `http://localhost:3002` | No | `github-verification-service` URL |
| `GITHUB_VERIFICATION_SERVICE_INTERNAL_SECRET` | Falls back to `INTERNAL_API_KEY` | No | Secret read by `application.properties` (`.env.example` names it `GITHUB_VERIFICATION_INTERNAL_SECRET`) |

> **Config mismatches to watch:**
> - `SecurityConfig.java` reads `cors.allowed-origin-patterns`, while `application.properties` sets `cors.allowed-origins`. Pass `CORS_ALLOWED_ORIGIN_PATTERNS` or align the property name if customizing origins.
> - `gateway/src/main/resources/.env.example` sets `OAUTH2_REDIRECT_URI`, while `GitHubOAuth2SuccessHandler.java` reads `app.oauth2.redirect-uri` (Spring relaxed binding expects `APP_OAUTH2_REDIRECT_URI`).
> - `frontend/vite.config.js` currently proxies `/api` to a hardcoded `trycloudflare.com` URL with leading/trailing spaces. Change `target` to `http://127.0.0.1:8080` for local dev, or set `VITE_API_BASE_URL`.

Generate a valid `JWT_SECRET` in PowerShell:

```powershell
[Convert]::ToBase64String((New-Object byte[] 48 | ForEach-Object { [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($_) }))
```

Or with OpenSSL:

```bash
openssl rand -base64 48
```

#### Revision Roadmap Service (`services/revision-roadmap-service/.env`)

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
| `KAFKA_CLIENT_ID` | `revision-roadmap-service` | No | Kafka client ID |
| `KAFKA_GROUP_ID` | `revision-roadmap-group` | No | Kafka consumer group |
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
- **Cause:** `frontend/vite.config.js` currently targets a hardcoded `trycloudflare.com` URL with leading/trailing spaces instead of your local Gateway.
- **Fix:** Update `server.proxy['/api'].target` in `frontend/vite.config.js` to `http://127.0.0.1:8080`, or set `VITE_API_BASE_URL=http://localhost:8080/api` in `frontend/.env`.

### `403 Forbidden` on `POST`, `PUT`, `PATCH`, or `DELETE` requests
- **Cause:** Spring Security enforces `X-XSRF-TOKEN` on cookie-authenticated mutations (except `/api/auth/login` and `/api/auth/register`). `originValidationFilter` also rejects requests whose `Origin` or `Referer` does not match allowed CORS patterns.
- **Fix:** Call `GET /api/auth/csrf` first and send the `XSRF-TOKEN` cookie value in the `X-XSRF-TOKEN` header (or use a pure `Authorization: Bearer <token>` header without auth cookies).

### `run.ps1` times out waiting for `/api/health`
- **Cause:** `GeneralController.java` (which defines `GET /api/health`) is currently located at `Documentation/GeneralController.java` instead of `gateway/src/main/java/com/aiupskillingplatform/controllers/GeneralController.java`.
- **Fix:** Move `GeneralController.java` back into `gateway/src/main/java/com/aiupskillingplatform/controllers/` (or start services manually and check `GET /api/tracks/10000000-0000-0000-0000-000000000001/graph`).

### `500 Server misconfigured: INTERNAL_API_KEY missing` or `401 Unauthorized internal request`
- **Cause:** All three Node.js services require `INTERNAL_API_KEY` and verify the `x-internal-secret` header using constant-time comparison. Also note `.env.example` in `gateway/` uses `GITHUB_VERIFICATION_INTERNAL_SECRET`, while `application.properties` reads `GITHUB_VERIFICATION_SERVICE_INTERNAL_SECRET` (falling back to `INTERNAL_API_KEY`).
- **Fix:** Set matching `INTERNAL_API_KEY` values in `gateway/`, `services/revision-roadmap-service/`, `services/github-verification-service/`, and (if used) `services/code-execution-engine/`.

### `github-verification-service` fails to connect to MongoDB locally
- **Cause:** `services/github-verification-service/.env.example` sets `MONGODB_URI=mongodb://mongodb:27017/github_verification`, which only resolves inside Docker Compose.
- **Fix:** Change `mongodb` to `localhost` in `.env` when running outside Docker.

### Custom frontend origin blocked by CORS
- **Cause:** `application.properties` defines `cors.allowed-origins=${CORS_ALLOWED_ORIGINS:...}`, but `SecurityConfig.java` reads `${cors.allowed-origin-patterns:...}`.
- **Fix:** Set `CORS_ALLOWED_ORIGIN_PATTERNS` in the Gateway environment, or use one of the built-in defaults (`localhost`, `127.0.0.1`, `*.trycloudflare.com`, `*.ngrok-free.app`, `*.ngrok.app`, `*.ngrok.io`, `*.loca.lt`).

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
| Gateway tests | `cd gateway && ./mvnw test` | Run JUnit tests (`11` test files) |
| Frontend | `cd frontend && npm run dev` | Run Vite dev server (`:5173`) |
| Frontend build | `cd frontend && npm run build` | Production Vite build |
| Frontend checks | `cd frontend && npm test && npm run lint` | Run Vitest (`12` test files) and ESLint |
| Revision service | `cd services/revision-roadmap-service && npm test` | Run Node test runner (`2` test files) |
| GitHub service | `cd services/github-verification-service && npm test` | Run Node test runner (`4` test files) |
| Code runner | `cd services/code-execution-engine && npm test` | Run Node test runner (`1` test file) |
| Windows launcher | `.\run.ps1 [-Test] [-StopDockerOnExit]` | Start stack + Cloudflare Quick Tunnel |

### Gateway endpoints (`http://localhost:8080`)

| Method | Path | Auth | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Currently moved to `Documentation/GeneralController.java` |
| `GET` | `/api/auth/csrf` | Public | Issues `XSRF-TOKEN` cookie |
| `POST` | `/api/auth/register` | Public | Creates `USER` account |
| `POST` | `/api/auth/login` | Public | Sets HttpOnly `access_token` & `refresh_token` cookies |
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
| `POST` | `/api/code-verification/verify` | Auth | Stub — returns `501 Not Implemented` |
| `POST` | `/api/mentor/tracks` | `MENTOR` / `ADMIN` | Creates a new track |

### Microservice endpoints & tooling

| Service | Base URL | Endpoints | Docs |
| :--- | :--- | :--- | :--- |
| `gateway` | `http://localhost:8080` | See table above | `/swagger-ui.html` |
| `revision-roadmap-service` | `http://localhost:3000` | `GET /`, `POST /api/roadmaps/milestone-failed`, `GET /api/roadmaps/adaptations/me`, `PATCH /api/roadmaps/adaptations/:adaptationId/checklist` | `/api-docs` |
| `github-verification-service` | `http://localhost:3002` | `GET /`, `POST /api/verify/start`, `GET /api/verify/by-request/:requestId`, `GET /api/verify/:sessionId`, `POST /api/verify/:sessionId/submit` | `/api-docs` |
| `code-execution-engine` | `http://localhost:3003` | `GET /`, `GET /health`, `POST /api/execute` (Java 21 only) | — |
| Kafka UI | `http://localhost:8085` | Local topic & message browser | — |

All `/api/*` routes on the three Node.js microservices require the `x-internal-secret` header matching `INTERNAL_API_KEY`.

### Kafka topics

- `roadmap.revision.requested`, `roadmap.revision.completed`, `roadmap.revision.requested.dlt`
- `github.verification.requested`, `github.verification.requested.dlt`, `github.verification.questions.generated`
- `github.verification.submission.requested`, `github.verification.submission.requested.dlt`, `github.verification.completed`

---

## Good to know

### Limitations

- `services/code-execution-engine` supports only `java` (`sourceCode` and `stdin` max 64 KB each, 10s compile timeout, 3s run timeout) and is not called by the Gateway yet.
- `github-verification-service` sends at most **6 source files** / **8,000 characters** per repo snapshot to Groq.
- Gateway async status stores are in-memory (`5,000` entry cap) and reset on restart.
- `FlywayConfig` runs `flyway.repair()` and sets `validateOnMigrate(false)`, alongside `spring.jpa.hibernate.ddl-auto=update`. Review before running against shared production databases.
- A leftover `roadmap-service/` folder at the repository root contains only `node_modules/`. The active service lives in `services/revision-roadmap-service/`.
- `GitHubVerificationClient.java` exists in `gateway/` but is unused; verification runs over Kafka.

### Security notes

- Replace the default `INTERNAL_API_KEY` (`my-super-secret-internal-key`) across all services and the Gateway before exposing any port.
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
