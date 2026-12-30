# AI Service (`services/ai-service`) — Spring Boot Integration Guide

This document is the integration contract between the **Spring Boot Gateway (`gateway`)** and **`ai-service`** (formerly `revision-roadmap-service`; Node.js + Express 5 + MongoDB + Groq + Kafka).

> **Note:** The main learning roadmap is static in PostgreSQL (`categories`, `steps`, `topics`, `resources`). `ai-service` hosts both **targeted milestone-failure recovery plans** (`/api/roadmaps/*` and `roadmap.revision.*`) and **mentor AI content generation** (`/api/roadmaps/mentor/*` and `mentor.ai.*`). All Spring Boot contracts remain unchanged after the rename.

---

## 1. Architecture & Responsibilities

| Service | Responsibility |
| :--- | :--- |
| **React Frontend** | Never calls `ai-service` directly. Calls Spring Boot with HttpOnly session cookies (`apiFetch` + `X-XSRF-TOKEN`). |
| **Spring Boot (`gateway`)** | Authenticates the user (cookie/JWT), grades milestone attempts (`milestone_attempts`, `milestone_attempt_questions`, `milestone_questions`) in PostgreSQL, collects wrong questions + existing static topics/resource URLs for that skill, publishes `roadmap.revision.requested` over Kafka (or calls HTTP with `x-internal-secret`), publishes `mentor.ai.requested` for mentor skill/assessment generation, and proxies adaptation read/checklist calls. |
| **Node.js (`ai-service`)** | Consumes `roadmap.revision.requested` (or handles `POST /api/roadmaps/milestone-failed`) and `mentor.ai.requested` (or `/api/roadmaps/mentor/*`), calls Groq (`openai` SDK / `openai/gpt-oss-20b` via `chat.completions.create`) with structured JSON output (`45s` timeout), validates HTTPS URLs & filters out already-seen URLs, stores versioned adaptations (`ACTIVE` / `ARCHIVED`) in MongoDB (`milestone_adaptations` collection), emits flat `roadmap.revision.completed` / `mentor.ai.completed` events, and serves adaptation read/checklist APIs. |

* **Swagger UI (HTTP inspection):** `http://localhost:3000/api-docs`

---

## 2. Base URL & Authentication

* **Base URL (local):** `http://localhost:3000/api/roadmaps`
* **Required Header on ALL `/api/roadmaps/*` requests:**
  ```http
  x-internal-secret: <INTERNAL_API_KEY>
  ```
* **User Identity (`userId`):**
  * `ai-service` does not parse browser JWTs. Spring Boot must inject the verified user UUID from the authenticated security context:
    * In `req.body.userId` for `POST` and `PATCH`
    * In query param `?userId=<uuid>` or header `x-user-id: <uuid>` for `GET`
  * Every MongoDB read and update filters by `userId` so one learner can never access or modify another learner's adaptation.

> **Security Rule:** Always grade milestone answers in Spring Boot before calling `ai-service`, and always inject `userId` on the Spring Boot side rather than trusting a `userId` from the browser.

---

## 3. Endpoints

### 3.1 Generate Milestone-Failure Study Plan & Checklist
`POST /api/roadmaps/milestone-failed`

Trigger this when a user submits a milestone assessment (`MilestoneService.submitMilestone`) and **`passed == false`** (e.g., `score < 6` out of `8`).

#### Request Body Format
```json
{
  "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
  "skillId": "44556677-8899-0011-2233-445566778899",
  "skillSlug": "spring-framework-ioc",
  "skillName": "Spring Framework and IoC",
  "attemptId": "9a1b2c3d-4e5f-6789-abcd-ef0123456789",
  "requestId": "req-milestone-fail-001",
  "score": 4,
  "totalQuestions": 8,
  "wrongQuestions": [
    {
      "questionText": "What is the key difference between BeanFactory and ApplicationContext in Spring?",
      "explanation": "ApplicationContext eagerly initializes singleton beans by default and adds enterprise features such as AOP, internationalization, and event publishing.",
      "difficulty": "INTERMEDIATE",
      "topicName": "ApplicationContext"
    },
    {
      "questionText": "Which callback runs after dependency injection is complete on a Spring bean?",
      "explanation": "@PostConstruct runs after bean properties and dependencies have been populated.",
      "difficulty": "INTERMEDIATE",
      "topicName": "Bean lifecycle"
    }
  ],
  "existingTopics": [
    {
      "name": "IoC container",
      "points": ["Inversion of control", "container role"]
    },
    {
      "name": "BeanFactory",
      "points": ["Lazy loading", "basic container"]
    },
    {
      "name": "ApplicationContext",
      "points": ["Features over BeanFactory", "configuration"]
    },
    {
      "name": "Bean lifecycle",
      "points": ["Instantiate", "initialize", "destroy", "callbacks"]
    }
  ],
  "existingResourceUrls": [
    "https://docs.spring.io/spring-framework/reference/core/beans/introduction.html",
    "https://www.baeldung.com/inversion-control-and-dependency-injection-in-spring"
  ]
}
```

#### Field Validation Rules
| Field | Required | Type | Notes |
| :--- | :--- | :--- | :--- |
| `userId` | **Yes** | String or Number | Non-empty verified user UUID from Spring Boot. |
| `skillSlug` / `skillName` / `skillId` | **At least one** | String | Non-empty string. If `skillSlug` is omitted, a slug is derived from `skillName` or `skillId`. |
| `attemptId` | Recommended | String | Non-empty string (`milestone_attempts.id`). Duplicate `(userId, attemptId)` returns `200 OK` with the existing adaptation instead of calling Groq again. |
| `requestId` | Recommended | String | Optional idempotency key. Duplicate `(userId, requestId)` returns `200 OK` with the existing adaptation. |
| `score` | Optional | Number | Non-negative number (`>= 0`). |
| `totalQuestions` | Optional | Number | Number `>= 1` (defaults to `8`). |
| `wrongQuestions` | Optional | Array | Array of missed question objects/details (e.g. `questionText`, `explanation`, `difficulty`, `topicName`). |
| `existingTopics` | Optional | Array | Static PostgreSQL `topics` (`name`, `points`) for this skill so Groq focuses on the exact concepts. |
| `existingResourceUrls` | Optional | Array of Strings | URLs from PostgreSQL `resources` table already shown to the user; Groq is instructed not to repeat them, and validation filters them out when alternatives exist. |

#### Responses
* **`201 Created`** — New `ACTIVE` adaptation generated and saved; any prior `ACTIVE` adaptation for `(userId, skillSlug)` is automatically set to `ARCHIVED`.
* **`200 OK`** — Duplicate `requestId` or `attemptId`; returns existing adaptation without calling Groq.
* **`400 Bad Request`** — Request validation failure.
* **`401 Unauthorized`** — Missing or invalid `x-internal-secret` header.
* **`502 Bad Gateway`** — Groq timeout/failure or invalid AI output (existing `ACTIVE` adaptation remains untouched).

#### Sample Response (`201 Created`)
```json
{
  "success": true,
  "data": {
    "_id": "692b1e4c9f8a1234567890ab",
    "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
    "skillId": "44556677-8899-0011-2233-445566778899",
    "skillSlug": "spring-framework-ioc",
    "skillName": "Spring Framework and IoC",
    "attemptId": "9a1b2c3d-4e5f-6789-abcd-ef0123456789",
    "requestId": "req-milestone-fail-001",
    "score": 4,
    "totalQuestions": 8,
    "status": "ACTIVE",
    "percentComplete": 0,
    "summary": "You scored 4/8 on Spring Framework and IoC. The missed questions show confusion around ApplicationContext vs. BeanFactory initialization timing and bean lifecycle callbacks. Review those two areas with visual walkthroughs and small hands-on exercises before retaking the test.",
    "topics": [
      {
        "topicId": "topic-1",
        "name": "ApplicationContext vs. BeanFactory Initialization",
        "reason": "You missed how ApplicationContext instantiates singleton beans eagerly at startup compared to BeanFactory's lazy loading.",
        "keyPoints": [
          "BeanFactory creates beans lazily on first getBean() call",
          "ApplicationContext pre-instantiates singletons on container startup",
          "ApplicationContext adds BeanPostProcessor auto-registration, AOP, and ApplicationEvents"
        ],
        "resources": [
          {
            "title": "Spring IoC Container & ApplicationContext Deep Dive",
            "url": "https://docs.spring.io/spring-framework/reference/core/beans/basics.html",
            "type": "documentation",
            "platform": "Spring",
            "description": "Official reference explaining container instantiation, configuration metadata, and ApplicationContext capabilities."
          },
          {
            "title": "Spring BeanFactory vs ApplicationContext Explained Visually",
            "url": "https://www.youtube.com/watch?v=If1Lw4pLLEo",
            "type": "video",
            "platform": "YouTube - Amigoscode",
            "description": "Step-by-step conceptual walkthrough of how Spring creates and manages beans inside ApplicationContext."
          }
        ]
      },
      {
        "topicId": "topic-2",
        "name": "Spring Bean Lifecycle & Initialization Callbacks",
        "reason": "You missed the order in which dependency injection and @PostConstruct / @PreDestroy callbacks execute.",
        "keyPoints": [
          "Constructor runs first, followed by dependency injection",
          "@PostConstruct executes only after all dependencies are injected",
          "@PreDestroy runs before container shutdown for singleton beans"
        ],
        "resources": [
          {
            "title": "Spring Bean Life Cycle Explained with Examples",
            "url": "https://www.geeksforgeeks.org/bean-life-cycle-in-java-spring/",
            "type": "article",
            "platform": "GeeksforGeeks",
            "description": "Clear sequence diagram and code examples covering @PostConstruct, InitializingBean, and @PreDestroy."
          },
          {
            "title": "Guide to @PostConstruct and @PreDestroy",
            "url": "https://www.baeldung.com/spring-postconstruct-predestroy",
            "type": "tutorial",
            "platform": "Baeldung",
            "description": "Concise tutorial demonstrating lifecycle annotations in a Spring Boot app."
          }
        ]
      }
    ],
    "checklist": [
      {
        "itemId": "check-1",
        "topicId": "topic-1",
        "task": "Compare BeanFactory lazy loading vs ApplicationContext eager singleton startup using a small log statement in a bean constructor",
        "completed": false
      },
      {
        "itemId": "check-2",
        "topicId": "topic-1",
        "task": "List 4 features ApplicationContext provides over BeanFactory (events, i18n, AOP integration, auto BeanPostProcessors)",
        "completed": false
      },
      {
        "itemId": "check-3",
        "topicId": "topic-2",
        "task": "Add @PostConstruct and @PreDestroy methods to a sample service bean and observe console execution order",
        "completed": false
      },
      {
        "itemId": "check-4",
        "topicId": "topic-2",
        "task": "Review BeanPostProcessor vs InitializingBean order and retake the Spring Framework IoC milestone quiz",
        "completed": false
      }
    ],
    "generation": {
      "model": "openai/gpt-oss-20b",
      "promptVersion": "milestone-adaptation-v1",
      "createdAt": "2026-11-30T17:10:12.400Z"
    },
    "createdAt": "2026-11-30T17:10:12.415Z",
    "updatedAt": "2026-11-30T17:10:12.415Z"
  }
}
```

---

### 3.2 Get Active Milestone Adaptation(s)
`GET /api/roadmaps/adaptations/me?userId=<userId>&skillSlug=<optional>&skillId=<optional>&includeArchived=<optional>`

#### Query Parameters
| Parameter | Required | Notes |
| :--- | :--- | :--- |
| `userId` | **Yes** | Verified user UUID (can also be sent via `x-user-id` header). |
| `skillSlug` | Optional | Filter to a single skill slug. If `skillSlug` or `skillId` is provided, returns a single object (or `404`). |
| `skillId` | Optional | Filter to a single skill UUID. |
| `includeArchived` | Optional | Pass `"true"` to include `ARCHIVED` adaptations; defaults to `ACTIVE` only. |

#### Sample Response — Single Skill (`GET /api/roadmaps/adaptations/me?userId=...&skillSlug=spring-framework-ioc`)
**`200 OK`**
```json
{
  "success": true,
  "data": {
    "_id": "692b1e4c9f8a1234567890ab",
    "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
    "skillId": "44556677-8899-0011-2233-445566778899",
    "skillSlug": "spring-framework-ioc",
    "skillName": "Spring Framework and IoC",
    "attemptId": "9a1b2c3d-4e5f-6789-abcd-ef0123456789",
    "score": 4,
    "totalQuestions": 8,
    "status": "ACTIVE",
    "percentComplete": 25,
    "summary": "You scored 4/8 on Spring Framework and IoC...",
    "topics": [ ... ],
    "checklist": [ ... ]
  }
}
```

**`404 Not Found`** (when `skillSlug` or `skillId` is provided and no matching adaptation exists):
```json
{
  "success": false,
  "message": "No active milestone adaptation found"
}
```

#### Sample Response — All Active Adaptations (`GET /api/roadmaps/adaptations/me?userId=...`)
**`200 OK`** (returns an array sorted by `updatedAt` descending; empty array `[]` if none exist):
```json
{
  "success": true,
  "data": [
    {
      "_id": "692b1e4c9f8a1234567890ab",
      "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
      "skillSlug": "spring-framework-ioc",
      "skillName": "Spring Framework and IoC",
      "status": "ACTIVE",
      "percentComplete": 25,
      "summary": "...",
      "topics": [ ... ],
      "checklist": [ ... ]
    }
  ]
}
```

---

### 3.3 Update Adaptation Checklist Item
`PATCH /api/roadmaps/adaptations/:adaptationId/checklist`

Updates a single checklist item's `completed` boolean and recalculates `percentComplete` (`0`–`100`).

#### Request Body Format
```json
{
  "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
  "itemId": "check-1",
  "completed": true
}
```

#### Field Validation Rules
| Field | Required | Type | Notes |
| :--- | :--- | :--- | :--- |
| `adaptationId` (path) | **Yes** | MongoDB ObjectId | Must be a valid 24-char ObjectId. |
| `userId` | **Yes** | String or Number | Verified user UUID (ownership check). |
| `itemId` | **Yes** | String | Non-empty checklist `itemId` (e.g., `"check-1"`). |
| `completed` | **Yes** | Boolean | Must be `true` or `false`. |

#### Sample Response (`200 OK`)
```json
{
  "success": true,
  "data": {
    "_id": "692b1e4c9f8a1234567890ab",
    "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
    "skillSlug": "spring-framework-ioc",
    "skillName": "Spring Framework and IoC",
    "status": "ACTIVE",
    "percentComplete": 25,
    "summary": "You scored 4/8 on Spring Framework and IoC...",
    "topics": [ ... ],
    "checklist": [
      {
        "itemId": "check-1",
        "topicId": "topic-1",
        "task": "Compare BeanFactory lazy loading vs ApplicationContext eager singleton startup using a small log statement in a bean constructor",
        "completed": true
      },
      {
        "itemId": "check-2",
        "topicId": "topic-1",
        "task": "List 4 features ApplicationContext provides over BeanFactory (events, i18n, AOP integration, auto BeanPostProcessors)",
        "completed": false
      },
      {
        "itemId": "check-3",
        "topicId": "topic-2",
        "task": "Add @PostConstruct and @PreDestroy methods to a sample service bean and observe console execution order",
        "completed": false
      },
      {
        "itemId": "check-4",
        "topicId": "topic-2",
        "task": "Review BeanPostProcessor vs InitializingBean order and retake the Spring Framework IoC milestone quiz",
        "completed": false
      }
    ],
    "updatedAt": "2026-11-30T17:15:00.120Z"
  }
}
```

* **`400 Bad Request`**: Invalid `adaptationId`, missing/empty `itemId`, or non-boolean `completed`.
* **`404 Not Found`**: Adaptation not found (or belongs to another `userId`), or `itemId` not found in `checklist`.

---

### 3.4 Standard Error Response Format
All `4xx` and `5xx` errors follow this shape:
```json
{
  "success": false,
  "message": "Human-readable error description"
}
```

| Status | When it happens |
| :--- | :--- |
| `400` | Missing/invalid `userId`, missing skill identifier (`skillSlug`/`skillName`/`skillId`), invalid `adaptationId`, invalid `itemId`, or non-boolean `completed` |
| `401` | Missing or invalid `x-internal-secret` header |
| `404` | Adaptation or checklist `itemId` not found (or belongs to another `userId`) |
| `500` | Unexpected server/database error |
| `502` | Groq timeout/failure or invalid AI output (existing `ACTIVE` adaptation stays untouched) |

---

## 4. Spring Boot Integration Guide (What to Add in `gateway`)

1. **PostgreSQL → Payload Mapping (inside `MilestoneService.submitMilestone` when `!passed`):**
   - `userId` ← `user.getId().toString()`
   - `skillId` ← `skill.getId().toString()`
   - `skillSlug` ← `skill.getSlug()`
   - `skillName` ← `skill.getName()`
   - `attemptId` ← `attempt.getId().toString()`
   - `score` ← `score` (`0..8`)
   - `totalQuestions` ← `total` (`8`)
   - `wrongQuestions` ← filter `attemptQuestions` where `!Boolean.TRUE.equals(maq.getIsCorrect())` and map `{ questionText, explanation, difficulty, topicName }` from `maq.getQuestion()` (`topicName` from `q.getNode().getTitle()` when present).
   - `existingTopics` & `existingResourceUrls` ← query static `topics` (`RoadmapTopicRepository`) and `resources` (`RoadmapResourceRepository`) for the skill/step so Groq avoids repeating already-seen resource URLs.
2. **HTTP Timeout:** `POST /api/roadmaps/milestone-failed` calls Groq with a `45s` timeout on the Node.js side. Keep Spring Boot's `RestClient` read timeout at **>= 60 seconds** (currently `90s` in `RevisionRoadmapsClient`).
3. **Non-blocking / Failure Isolation:** If `ai-service` returns `502` or times out (or Kafka is unreachable), log the warning and still return the graded `SubmitMilestoneResponse` (`passed = false`) so the user's test submission in PostgreSQL is never rolled back.
4. **Idempotency:** Always pass `attemptId` (and/or a deterministic `requestId`); repeated calls for the same failed attempt return `200 OK` with the saved MongoDB document without invoking Groq again.
5. **Environment Config:** Ensure `gateway` (`roadmap.service.internal-secret`) and `ai-service` (`INTERNAL_API_KEY`) use the exact same secret sent in `x-internal-secret`.

---

## 5. Kafka Asynchronous Integration (`gateway` ↔ `ai-service`)

To avoid blocking Spring Boot HTTP threads for up to 45–90s while Groq generates a recovery plan, `ai-service` listens for milestone failures on Kafka and emits a completion event when done.

### 5.1 Topics

These match `KafkaTopicConfig` in `gateway`:

| Topic | Producer | Consumer | Key | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `roadmap.revision.requested` | Spring Boot `gateway` | `ai-service` (`groupId: revision-roadmap-group`) | `userId` | Request generation of an AI recovery roadmap after a failed milestone. |
| `roadmap.revision.completed` | `ai-service` | Spring Boot `gateway` (`groupId: gateway-group`) | `userId` | Notifies `gateway` that a new adaptation was created and saved in MongoDB. |
| `roadmap.revision.requested.dlt` | `ai-service` | Ops / Dead-letter monitor | `userId` or `"invalid-json"` | Receives unparseable JSON, invalid payloads, or failed processing events without blocking the partition. |
| `mentor.ai.requested` | Spring Boot `gateway` | `ai-service` (`groupId: revision-roadmap-group`) | `jobId` | Request draft `SKILLS` or `ASSESSMENTS` generation for mentors. |
| `mentor.ai.completed` | `ai-service` | Spring Boot `gateway` (`groupId: gateway-group`) | `jobId` | Delivers flat `MentorAiCompletedEvent` (`COMPLETED` / `FAILED`). |
| `mentor.ai.requested.dlt` | `ai-service` | Ops / Dead-letter monitor | `jobId` or `"invalid-json"` | Dead-letter topic for mentor AI parse, validation, or processing errors. |

> **Partition Ordering:** Always set the Kafka message key to `userId` for revision events and `jobId` for mentor AI events.

---

### 5.2 Producing `roadmap.revision.requested` (from Spring Boot `gateway`)

Send a JSON string using `KafkaTemplate` (`JacksonJsonSerializer` with `spring.kafka.producer.properties.spring.json.add.type.headers=false`, avoiding Spring `__TypeId__` header mismatches with Node.js).

#### Recommended Event Envelope
`ai-service` accepts either the standard envelope below or a flat payload object:

```json
{
  "eventId": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  "eventType": "roadmap.revision.requested",
  "version": 1,
  "occurredAt": "2026-12-16T06:00:00.000Z",
  "correlationId": "attempt-9a1b2c3d-4e5f-6789-abcd-ef0123456789",
  "payload": {
    "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
    "skillId": "44556677-8899-0011-2233-445566778899",
    "skillSlug": "spring-framework-ioc",
    "skillName": "Spring Framework and IoC",
    "attemptId": "9a1b2c3d-4e5f-6789-abcd-ef0123456789",
    "requestId": "req-milestone-fail-001",
    "score": 4,
    "totalQuestions": 8,
    "wrongQuestions": [
      {
        "questionText": "What is the key difference between BeanFactory and ApplicationContext in Spring?",
        "explanation": "ApplicationContext eagerly initializes singleton beans by default...",
        "difficulty": "INTERMEDIATE",
        "topicName": "ApplicationContext"
      }
    ],
    "existingTopics": [
      { "name": "IoC container", "points": ["Inversion of control", "container role"] }
    ],
    "existingResourceUrls": [
      "https://docs.spring.io/spring-framework/reference/core/beans/introduction.html"
    ]
  }
}
```

#### Consumer Validation & Idempotency Rules
- **Required fields:** `payload.userId` and at least one of `skillSlug`, `skillName`, or `skillId` (otherwise the message is routed to `roadmap.revision.requested.dlt`).
- **Idempotency:** `src/features/revision-adaptation/service.js` checks MongoDB for `(userId, requestId)` (falling back to `event.correlationId` / `event.eventId` if `requestId` is omitted) and `(userId, attemptId)`, and handles concurrent `E11000` duplicate-key races. Duplicate deliveries reuse the existing adaptation and skip Groq, while the consumer still emits a flat `COMPLETED` event to `roadmap.revision.completed` so Gateway status tracking stays consistent.

---

### 5.3 Consuming `roadmap.revision.completed` (in Spring Boot `gateway`)

When processing completes (either a newly created or reused adaptation, or a validation/processing failure), `ai-service` publishes flat JSON (matching `RevisionRoadmapCompletedEvent` in `gateway`):

```json
{
  "requestId": "req-milestone-fail-001",
  "userId": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
  "attemptId": "9a1b2c3d-4e5f-6789-abcd-ef0123456789",
  "skillId": "44556677-8899-0011-2233-445566778899",
  "skillSlug": "spring-framework-ioc",
  "adaptationId": "6b222662d4dccd78d201c897",
  "status": "COMPLETED",
  "errorMessage": null
}
```
*(On validation/processing failure, `status` is `"FAILED"`, `adaptationId` is `null`, and `errorMessage` contains the error string.)*

#### Spring Boot Configuration (`application.properties`)
```properties
spring.kafka.bootstrap-servers=${KAFKA_BOOTSTRAP_SERVERS:localhost:9092}
spring.kafka.producer.key-serializer=org.apache.kafka.common.serialization.StringSerializer
spring.kafka.producer.value-serializer=org.springframework.kafka.support.serializer.JacksonJsonSerializer
spring.kafka.producer.properties.spring.json.add.type.headers=false
spring.kafka.consumer.group-id=gateway-group
spring.kafka.consumer.auto-offset-reset=earliest
spring.kafka.consumer.key-deserializer=org.apache.kafka.common.serialization.StringDeserializer
spring.kafka.consumer.value-deserializer=org.springframework.kafka.support.serializer.ErrorHandlingDeserializer
spring.kafka.consumer.properties.spring.deserializer.value.delegate.class=org.springframework.kafka.support.serializer.JacksonJsonDeserializer
spring.kafka.consumer.properties.spring.json.trusted.packages=com.aiupskillingplatform.*
spring.kafka.consumer.properties.spring.json.use.type.headers=false
spring.kafka.consumer.properties.spring.json.value.default.type=com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapCompletedEvent
```

Once `gateway` receives `roadmap.revision.completed` (or when the learner opens the roadmap page), `gateway` can fetch the full adaptation document via `GET /api/roadmaps/adaptations/me?userId=<uuid>&skillSlug=<slug>` and update checklist items via `PATCH /api/roadmaps/adaptations/:adaptationId/checklist`.

---

## 6. Mentor AI Content Generation (`mentor.ai.*` & HTTP Mirrors)

`gateway` triggers mentor draft generation asynchronously via `MentorAiKafkaProducer` and consumes results via `MentorAiKafkaConsumer` (`mentorAiKafkaListenerContainerFactory`, `StringDeserializer`).

### 6.1 Request Payload (`mentor.ai.requested`, flat JSON)
- Required: `jobId` (string), `jobType` (`"SKILLS"` or `"ASSESSMENTS"`), `trackName` (string)
- For `SKILLS`: optional `mentorId`, `trackDescription`, `prompt`, `targetLevel`, `skillCount` (`1..20`, default `6`), `existingSkills` (array)
- For `ASSESSMENTS`: required `skillName`; optional `mentorId`, `skillDescription`, `difficultyLevel`, `prompt`, `questionCount` (`1..20`, default `5`)

### 6.2 Completion Event (`mentor.ai.completed`, flat JSON)
Matches `MentorAiCompletedEvent` in `gateway`:
```json
{
  "jobId": "job-123",
  "jobType": "SKILLS",
  "status": "COMPLETED",
  "draftPayload": { "editable": true, "autoPublished": false, "skills": [] },
  "errorMessage": null
}
```
For `ASSESSMENTS`, `draftPayload` is `{ "questions": [...] }` with `questionText`, `questionType` (`"MCQ"`), `options` (`{ A, B, ... }`), `correctAnswer`, `explanation`, `difficulty`, and `difficultyParameter` (clamped to `[-2, 2]`).

### 6.3 HTTP Mirror Endpoints
Not called by `gateway` (provided for manual testing and Swagger UI at `/api-docs`):
- `POST /api/roadmaps/mentor/skills` (requires `x-internal-secret`)
- `POST /api/roadmaps/mentor/assessments` (requires `x-internal-secret`)

### 6.4 Service Health Checks
- `GET /` → `200` `{ "status": "ok", "service": "ai-service" }`
- `GET /health` → `200` / `503` `{ "status": "ok" | "degraded", "service": "ai-service", "mongodb": "connected" | "disconnected" }`
