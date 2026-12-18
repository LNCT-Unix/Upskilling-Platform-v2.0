# Technical Architecture Guide: IRT Assessment, Skill Graph, and Static Roadmap Page

This document explains the end-to-end architecture, REST APIs, database/DTO contracts, and frontend-backend interactions for:
1. **IRT Assessment** (Initial Track Adaptive Assessment)
2. **Skill Graph** (Interactive Prerequisite DAG + Skill Unlock Quick Test)
3. **Roadmap Page (Static)** (Structured Category → Step → Topic Learning Path)

> **Note:** Your prompt mentioned "four features" and listed three. Because **Skill Unlock Quick Tests** (`/api/skills/{skillId}/questions` and `PATCH /api/skills/{skillId}/unlock`) are directly embedded in the Skill Graph flow and `SkillQuestionService.unlockSkill` is shared with IRT Assessment, that integration is also documented in Section 2.

---

## High-Level System Overview

All frontend views are lazy-loaded React components served under `AppLayout` (`frontend/src/App.jsx`, except standalone `/`, `/login`, `/signup`, `/oauth2/callback`, and `/coding-workspace/:skillId`) and communicate with the Spring Boot gateway (`gateway`) via `API_BASE_URL` (`frontend/src/api/config.js`, defaulting to `/api`) and `apiFetch` (`frontend/src/api/auth.js`). Authentication uses HttpOnly `access_token` / `refresh_token` cookies with `XSRF-TOKEN` CSRF protection and automatic `401` token refresh (with `Authorization: Bearer <JWT>` also supported for non-browser API clients) checked by `SecurityConfig.java`.

```mermaid
flowchart LR
    subgraph Frontend ["React Frontend (frontend/src)"]
        A["/assessment\nAssessment.jsx"]
        SG["/skills\nSkillGraph.jsx + SkillCanvas.jsx"]
        RM["/roadmap\nroadmap.jsx + useRoadmapData.js"]
        MA["/milestone-assessment/:skillId\nMilestoneAssessment.jsx"]
        CW["/coding-workspace/:skillId\nCodingWorkspace.jsx"]
    end

    subgraph Gateway ["Spring Boot Gateway (gateway)"]
        AC["AssessmentController\n/api/tracks/{trackSlug}/assessment/*"]
        SGC["SkillGraphController\n/api/tracks/{trackId}/graph\n/api/progress/tracks/{trackId}/graph"]
        SQC["SkillQuestionController\n/api/skills/{skillId}/*"]
        RPC["RoadmapPageController\n/api/roadmap/*"]
        RVC["RevisionRoadmapsController\n/api/revision-roadmaps/*"]
        RMC["RoadmapController\n/api/roadmaps/*"]
    end

    subgraph Services ["Backend Services & Persistence"]
        AS["AssessmentService"]
        SQS["SkillQuestionService"]
        SGS["SkillGraphService\n(+ SkillGraphCacheService / Redis 6h)"]
        RPS["RoadmapPageService\n(+ RoadmapStructureCacheService / Redis 12h)"]
        RVS["RevisionRoadmapsService\n(Kafka <-> revision-roadmap-service)"]
        DB[("PostgreSQL\n(Flyway V1–V35)")]
    end

    A --> AC --> AS
    AS --> SQS
    SG --> SGC --> SGS
    SG --> SQC --> SQS
    SG -.->|Quick Test on Locked Skill| MA
    RM --> RPC --> RPS
    RM --> RVC --> RVS
    RM -.->|Take Quiz after Step Done| MA
    RM -.->|Take Test after Step Done| CW
    CW --> RPC
    RMC -.-> DB
    AS --> DB
    SQS --> DB
    SGS --> DB
    RPS --> DB
```

---

## 1. IRT Assessment

### Purpose
Evaluates a user's baseline knowledge across a curated sequence of 12 foundational skills in a track (currently `backend-development` in `AssessmentService.TRACK_ASSESSMENT_SKILLS`), adapts question difficulty step-by-step based on correctness, and unlocks mastered skills in `UserSkillMastery`.

### Key Files
- **Backend Controller:** `gateway/src/main/java/com/aiupskillingplatform/controllers/IrtAssessment/AssessmentController.java`
- **Backend Service:** `gateway/src/main/java/com/aiupskillingplatform/services/assessment/AssessmentService.java`
- **Shared Unlock Logic:** `gateway/src/main/java/com/aiupskillingplatform/services/skillUnlockQs/SkillQuestionService.java`
- **DTOs:** `AssessmentStepResponse`, `AnswerResultResponse`, `SubmitAnswerRequest`, `AssessmentQuestionDTO`, `AssessmentSkillDTO` (`gateway/.../dto/assessment/`)
- **Frontend Component:** `frontend/src/components/assessment/Assessment.jsx`

### API Endpoints (Authenticated)

| Method | Endpoint | Purpose | Response DTO |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/tracks/{trackSlug}/assessment/start` | Starts assessment at index `0` with `BEGINNER` difficulty | `AssessmentStepResponse` |
| `POST` | `/api/tracks/{trackSlug}/assessment/answers` | Evaluates answer, unlocks skill if correct, returns next step | `AnswerResultResponse` |

#### Request / Response Shapes
- **`POST /api/tracks/{trackSlug}/assessment/answers` (`SubmitAnswerRequest`)**:
  ```json
  {
    "questionId": "uuid",
    "selectedAnswer": "A",
    "difficulty": "BEGINNER"
  }
  ```
- **`AssessmentStepResponse`**:
  `questionIndex`, `questionNumber` (1-based), `totalQuestions` (12), `completed` (boolean), `skill` (`AssessmentSkillDTO`: `id`, `name`, `slug`, `categoryName`, `categoryId`, `status`), `question` (`AssessmentQuestionDTO`: `id`, `text`, `type`, `options`, `difficulty`), `message`.
- **`AnswerResultResponse`**:
  `correct` (boolean), `correctAnswer` (string), `explanation` (string), `next` (`AssessmentStepResponse`).

### End-to-End Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as Assessment.jsx
    participant Ctrl as AssessmentController
    participant Svc as AssessmentService
    participant Unlock as SkillQuestionService
    participant DB as Repositories (Question, Skill, Mastery)

    User->>UI: Click "Start Test"
    UI->>Ctrl: GET /api/tracks/{trackSlug}/assessment/start (HttpOnly cookie / Bearer JWT)
    Ctrl->>Svc: start(trackSlug, difficulty, auth)
    Svc->>DB: Lookup User & Skill[0] ("variables-data-types")
    Svc->>DB: Pick random active Question (difficulty = BEGINNER)
    Svc-->>UI: AssessmentStepResponse (index=0, question, skill)
    UI-->>User: Render Question 1 of 12

    loop For each question
        User->>UI: Select option key (e.g., "B")
        UI->>Ctrl: POST /api/tracks/{trackSlug}/assessment/answers (with X-XSRF-TOKEN)
        Ctrl->>Svc: submitAnswer(trackSlug, req, auth)
        Svc->>DB: Load Question & linked Skill, locate answeredIndex
        Svc->>Svc: isCorrect(question, selectedAnswer)
        alt Answer is correct
            Svc->>Unlock: unlockSkill(user, skill)
            Unlock->>DB: Set UserSkillMastery.status = "UNLOCKED" (if null/LOCKED)
        end
        Svc->>Svc: normalizeDifficulty(currentDifficulty, correct)
        Svc->>DB: buildStep(answeredIndex + 1, nextDifficulty, user)
        Svc-->>UI: AnswerResultResponse (correct, explanation, next)
        UI-->>User: Show feedback banner + "Next" / "Finish"
    end

    User->>UI: Click "Finish" (when next.completed == true)
    UI->>UI: Save assessment_completed & last_test_score to localStorage
    UI-->>User: Render Results screen (links to /roadmap, /dashboard, /skills)
```

### Adaptive Difficulty State Machine
`AssessmentService.normalizeDifficulty(currentDifficulty, correct)` steps difficulty up on a correct answer and down on a wrong answer:

```mermaid
stateDiagram-v2
    [*] --> BEGINNER : Start Assessment
    BEGINNER --> MEDIUM : Correct
    BEGINNER --> BEGINNER : Wrong
    MEDIUM --> HARD : Correct
    MEDIUM --> BEGINNER : Wrong
    HARD --> HARD : Correct
    HARD --> MEDIUM : Wrong
```

### Frontend Behavior Notes (`Assessment.jsx`)
- **Redirect Guard:** If `?skillId=` or `?skill=` query params are present, `Assessment.jsx` immediately redirects to `/milestone-assessment/:skillIdentifier` instead of running the track-level IRT flow.
- **Client Scoring:** Tracks `correct` and `wrong` counts locally (`score = correct - wrong`) and persists `assessment_completed` and `last_test_score` in `localStorage` upon completion.

---

## 2. Skill Graph

### Purpose
Visualizes a learning track's skills and prerequisite dependencies as an interactive Directed Acyclic Graph (DAG) grouped into horizontal category lanes. Authenticated users see their personalized mastery state (`LOCKED`, `UNLOCKED`, `MASTERED`/`COMPLETED`) and can launch a 5-question Quick Test on any `LOCKED` skill.

### Key Files
- **Backend Controllers:**
  - `gateway/src/main/java/com/aiupskillingplatform/controllers/dag/SkillGraphController.java`
  - `gateway/src/main/java/com/aiupskillingplatform/controllers/skillUnlockQs/SkillQuestionController.java`
  - `gateway/src/main/java/com/aiupskillingplatform/controllers/dag/RoadmapController.java` (per-skill node roadmap)
- **Backend Services:**
  - `gateway/src/main/java/com/aiupskillingplatform/services/dag/SkillGraphService.java`
  - `gateway/src/main/java/com/aiupskillingplatform/services/skillUnlockQs/SkillQuestionService.java`
- **DTOs:** `SkillGraphResponseDTO`, `SkillGraphNodeDTO`, `SkillGraphEdgeDTO` (`gateway/.../dto/dag/`)
- **Frontend Components & Utilities:**
  - `frontend/src/components/skillgraph/SkillGraph.jsx`
  - `frontend/src/components/skillgraph/SkillCanvas.jsx` (uses `@xyflow/react`)
  - `frontend/src/components/skillgraph/graphUtils.js` (uses `@dagrejs/dagre`)
  - `frontend/src/components/skillgraph/useSkillQuestions.js`
  - `frontend/src/api/skillQuestions.js`

### API Endpoints

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/tracks/{trackId}/graph` | Public (`permitAll`) | Static graph (`status: null`, `masteryScore: null`) |
| `GET` | `/api/progress/tracks/{trackId}/graph` | Authenticated | Personalized graph with `UserSkillMastery` `status` & `masteryScore` |
| `GET` | `/api/skills/{skillId}/questions` | Authenticated | Returns 5 active `MilestoneQuestion` items (`id`, `questionText`, `options`, `correctAnswer`, `difficulty`) for Quick Test |
| `PATCH` | `/api/skills/{skillId}/unlock` | Authenticated | Unlocks a skill (`LOCKED` → `UNLOCKED`) in `UserSkillMastery` |

> **Default Track ID:** Frontend currently queries `DEFAULT_TRACK_ID = "10000000-0000-0000-0000-000000000001"` (`graphUtils.js`). Static graph data (`static-skill-graph`, `skill-graph-topo`, `skill-graph-edges`) is cached in Redis with a 6-hour TTL via `SkillGraphCacheService`.

### Backend Graph Construction (`SkillGraphService`)
1. `validateTrack(trackId)` verifies the track exists and is active.
2. `getTopologicalOrder(trackId)` runs **Kahn's Algorithm** with a `PriorityQueue` ordered by `(sortOrder ASC, name ASC)`:
   - Computes `inDegree` for all active skills in the track.
   - Processes zero-in-degree skills deterministically; throws `IllegalStateException("Cycle detected in track graph")` if `ordered.size() != skills.size()`.
3. For `getPersonalizedSkillGraph`, fetches `UserSkillMastery` records for `(userId, trackId)` and maps each skill to its `status` (default `"LOCKED"`) and `masteryScore` (default `0.0`).
4. `getEdges(trackId)` returns `SkillGraphEdgeDTO(prerequisiteSkillId, dependentSkillId)` for edges where both endpoints are active.

### Frontend Layout & Interaction Flow

```mermaid
flowchart TD
    Mount["SkillGraph.jsx mounts"] --> CheckUser{"getCurrentUser() in localStorage?"}
    CheckUser -- No --> Login["Redirect to /login"]
    CheckUser -- Yes --> FetchGraph["apiFetch GET /api/progress/tracks/{trackId}/graph"]
    FetchGraph --> Filter["User selects Category filter\n(ALL or specific categoryName)"]
    Filter --> Layout["graphUtils.calculateCategoryLayout()\nDagre LR layout per category lane"]
    Layout --> Render["SkillCanvas.jsx (@xyflow/react)\nRender SkillCardNode + smoothstep edges"]
    Render --> ClickNode["User clicks a SkillCardNode"]
    ClickNode --> Highlight["Highlight connected edges\n(violet animated)"]
    ClickNode --> IsLocked{"Selected node\nstatus == LOCKED?"}
    IsLocked -- Yes --> ShowBtn["Show 'Take Quick Test' button in GraphHeader"]
    ShowBtn --> ClickTest["User clicks 'Take Quick Test'"]
    ClickTest --> FetchQs["useSkillQuestions -> GET /api/skills/{id}/questions\n(requires exactly 5 questions)"]
    FetchQs --> NavMA["Navigate to /milestone-assessment/:skillId\nwith quickTestQuestions in router state"]
```

### Node Visual States (`SkillCardNode` in `SkillCanvas.jsx`)
- **Mastered** (`COMPLETED`, `MASTERED`): Emerald border + `CheckCircle2` icon.
- **Unlocked** (`UNLOCKED`, `AVAILABLE`, `IN_PROGRESS`): Violet border + `Unlock` icon.
- **Locked** (`LOCKED`): Slate border/background + `Lock` icon; enables the **Take Quick Test** action in `GraphHeader`.
- **Selected**: Violet border with `ring-2 ring-violet-500/25` and animated violet incoming/outgoing edges.

---

## 3. Roadmap Page (Static)

### Purpose
Presents a hierarchical, sequential learning curriculum (**Category → Step → Topic**) for a track (`?track=backend-development` by default), with static structure cached in Redis (`RoadmapStructureCacheService`, 12h TTL), per-topic completion tracking persisted in PostgreSQL (`RoadmapUserProgress`) + `localStorage` cache, categorized learning resources (`videos`, `docs`, `courses`), coding practice questions (`GET /api/roadmap/questions`, `V31`–`V32`), AI milestone-failure revision plans (`/api/revision-roadmaps/*`), and step-level **Take Quiz →** (`/milestone-assessment/:skillIdentifier`) and **Take Test →** (`/coding-workspace/:skillIdentifier`) triggers.

### Key Files
- **Backend Controller:** `gateway/src/main/java/com/aiupskillingplatform/controllers/roadmap/RoadmapPageController.java`
- **Backend Exception Handler:** `gateway/src/main/java/com/aiupskillingplatform/controllers/roadmap/RoadmapExceptionHandler.java`
- **Backend Service:** `gateway/src/main/java/com/aiupskillingplatform/services/roadmap/RoadmapPageService.java`
- **DTOs:** `RoadmapStructureResponseDTO`, `CategoryDTO`, `StepDTO`, `TopicDTO`, `UserProgressResponseDTO`, `UpdateProgressRequestDTO`, `TopicResourceResponseDTO` (`gateway/.../dto/roadmap/`)
- **Frontend Components & Hooks:**
  - `frontend/src/components/roadmap/roadmap.jsx`
  - `frontend/src/components/roadmap/useRoadmapData.js`
  - `frontend/src/components/roadmap/roadmapUtils.js`

### API Endpoints (Authenticated)

| Method | Endpoint | Query / Body | Response DTO |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/roadmap` | `?track={trackSlug}` | `RoadmapStructureResponseDTO` (`categories[]` → `steps[]` → `topics[]`) |
| `GET` | `/api/roadmap/progress` | `?track={trackSlug}` | `UserProgressResponseDTO` (`completed: string[]` of `topicKey`s) |
| `PUT` | `/api/roadmap/progress/{topicKey}` | `?track={trackSlug}`, Body: `{ "done": boolean }` | `UserProgressResponseDTO` (updated `completed[]`) |
| `GET` | `/api/roadmap/topics/{topicKey}/resources` | `?type={videos\|docs\|courses\|all}&track={trackSlug}` | `List<TopicResourceResponseDTO>` (`title`, `url`) |
| `GET` | `/api/roadmap/questions` | `?track={trackSlug}` (optional) | `List<TopicQuestionResponseDTO>` (1 coding question per topic) |

### Data Hierarchy & Sequential Unlocking Logic

```mermaid
flowchart TB
    Track["Track (e.g. backend-development)"] --> Cat["RoadmapCategory\n(id, title)"]
    Cat --> Step["RoadmapStep\n(id, title)"]
    Step --> Topic["RoadmapTopic\n(id / topicKey, name, points[])"]
    Topic --> Res["RoadmapResource\n(type: videos | docs | courses, title, url)"]
    Topic --> Prog["RoadmapUserProgress\n(user_id, topic_key, completed_at)"]
```

In `roadmap.jsx`, steps are flattened into `allSteps` across all categories and linked to skills (`steps.skill_id` from `V30`, exposed as `skillStatuses` / `skillId` / `skillSlug` on `RoadmapStructureResponseDTO`):
- **Step 0** is always unlocked (`isStepUnlocked` returns `true` for index `0`).
- **Step $i$ ($i > 0$)** unlocks when the previous step's milestone skill is mastered (`skillStatuses[prevSkillSlug]` is `"MASTERED"` or `"COMPLETED"`), or if all topics in Step $i - 1$ are completed when `skillStatuses` isn't available.
- **Category Status**:
  - `Completed`: All steps in the category are done.
  - `In Progress`: Not all done, but the category's first step is unlocked.
  - `Locked`: First step is still locked.
- **Step Quiz & Coding Triggers**: When `allTopicsCompleted` is true for an open step (and no active failed-milestone revision is pending), **Take Quiz →** navigates to `/milestone-assessment/:skillIdentifier` and **Take Test →** navigates to `/coding-workspace/:skillIdentifier`. If a milestone fails, `RevisionPrompt` and `RevisionPanel` surface the AI recovery checklist from `/api/revision-roadmaps/*`.

### Frontend-Backend Sequence Diagram (`useRoadmapData.js` + `RoadmapPageController`)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as roadmap.jsx
    participant Hook as useRoadmapData.js
    participant Ctrl as RoadmapPageController
    participant Svc as RoadmapPageService
    participant DB as PostgreSQL

    User->>UI: Open /roadmap?track=backend-development
    UI->>Hook: Initialize useRoadmapData(track)
    par Fetch Structure & Progress
        Hook->>Ctrl: GET /api/roadmap?track=backend-development
        Ctrl->>Svc: getRoadmapStructure(track)
        Svc->>DB: Query categories, steps, topics
        Svc-->>Hook: RoadmapStructureResponseDTO
    and
        Hook->>Ctrl: GET /api/roadmap/progress?track=backend-development
        Ctrl->>Svc: getUserProgress(userId, track)
        Svc->>DB: Query completed topicKeys
        Svc-->>Hook: UserProgressResponseDTO
    end
    Hook->>Hook: Sync completed[] to localStorage ("roadmapCompletedTopics:{track}")
    UI-->>User: Render Category list (Completed / In Progress / Locked)

    User->>UI: Drill into Category -> Step -> Click Topic checkbox
    UI->>Hook: toggleTopic(topicKey)
    Hook->>Hook: Optimistically update completed[] & localStorage
    Hook->>Ctrl: PUT /api/roadmap/progress/{topicKey}?track=... { done }
    Ctrl->>Svc: updateProgress(user, track, topicKey, done)
    alt done == true
        Svc->>DB: Insert RoadmapUserProgress (if absent)
    else done == false
        Svc->>DB: Delete RoadmapUserProgress
    end
    Svc-->>Hook: Updated UserProgressResponseDTO
    Note over Hook: Reverts optimistic state if API call fails

    User->>UI: Click "Resources" -> Select type (videos / docs / courses)
    UI->>Hook: loadResources(topicKey, type)
    alt Not cached in resources["{topicKey}-{type}"]
        Hook->>Ctrl: GET /api/roadmap/topics/{topicKey}/resources?type=...&track=...
        Ctrl->>Svc: getTopicResources(topicKey, type, track)
        Svc->>DB: Query RoadmapResource
        Svc-->>Hook: List<TopicResourceResponseDTO>
        Hook->>Hook: Cache in resources state
    end
    UI-->>User: Render external resource links
```

---

## Quick Reference: Auth & Error Handling Summary

- **Authentication (`SecurityConfig.java`)**:
  - Public (`permitAll`): `/api/tracks/*/graph`, `/api/roadmaps/**`.
  - Authenticated (HttpOnly `access_token` cookie or `Bearer JWT`): `/api/tracks/{trackSlug}/assessment/**`, `/api/progress/tracks/{trackId}/graph`, `/api/skills/**`, `/api/roadmap/**`, `/api/milestones/**`, `/api/revision-roadmaps/**`.
  - On `401 Unauthorized` (after `apiFetch` attempts `POST /api/auth/refresh`), frontend clears auth session and redirects to `/login`.
- **Error Responses**:
  - `RoadmapExceptionHandler` (for `/api/roadmap/**`) and `DagExceptionHandler` (for `/api/tracks/*/graph`, `/api/progress/tracks/*/graph`, `/api/roadmaps/**`) return structured `ApiErrorResponse` payloads for `400`, `401`, `403`, `404`, and `500`.
  - `AssessmentService` and `SkillQuestionService` throw `ResponseStatusException` (`400`, `401`, `404`).
