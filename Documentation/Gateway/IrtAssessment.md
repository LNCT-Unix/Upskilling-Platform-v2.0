# **Feature: IRT Assessment**

**Author:** Dev Sharma | **Status:** Active | **Updated:** 2026-12-18  
**Module:** `gateway/src/main/java/com/aiupskillingplatform/controllers/IrtAssessment` & `frontend/src/components/assessment/Assessment.jsx`

---

## **1. Overview**

**Purpose:** Provides an onboarding diagnostic assessment for a learning track (`backend-development`) that evaluates a learner across 12 core skills and unlocks mastered skills in their profile.  
**Problem:** New learners lacked an automated way to verify prior knowledge and unlock foundational skills on the skill graph/roadmap before starting lessons.  
**In scope:** Track-level 12-skill diagnostic flow (`start` and `submitAnswer`), difficulty-filtered question selection (`BEGINNER`, `MEDIUM`, `HARD`), answer grading with explanations, and `LOCKED` to `UNLOCKED` skill mastery updates.  
**Out of scope:** Live Item Response Theory (IRT) $\theta$ ability estimation, per-attempt persistence (`assessment_attempts` / `assessment_responses`), and skill-specific milestone quizzes (handled by `MilestoneAssessment`).

---

## **2. Architecture**

**Sits in:** Frontend (`Assessment.jsx`) -> Gateway (`AssessmentController`, `AssessmentService`) -> Repositories -> PostgreSQL

**Components**
- `AssessmentController`: Exposes `/api/tracks/{trackSlug}/assessment/start` and `/answers`; validates request DTOs and passes Spring Security `Authentication`.
- `AssessmentService`: Enforces the 12-skill track sequence, resolves users from `Authentication`, picks random questions with adaptive difficulty stepping (`normalizeDifficulty`), grades answers, and unlocks `UserSkillMastery` via `SkillQuestionService.unlockSkill`.
- `QuestionRepository` / `SkillRepository` / `UserSkillMasteryRepository` / `UserRepository`: JPA data access for questions, skill links, users, and mastery rows.
- `Assessment.jsx`: React UI managing `start`, `test`, and `result` screens, +1/-1 display scoring, and `apiFetch` (HttpOnly cookie + CSRF + automatic refresh) requests.

**Stack:** React 19, Tailwind CSS v4, Java 21, Spring Boot 4.1.2, Spring Security (JWT), Spring Data JPA / Hibernate, PostgreSQL (JSONB), Flyway.

**Diagram**

```mermaid
flowchart LR
    C["Client (Assessment.jsx)"] -->|JWT + REST| CTRL["AssessmentController"]
    CTRL --> SVC["AssessmentService"]
    SVC --> QREPO["QuestionRepository"]
    SVC --> SREPO["SkillRepository"]
    SVC --> MREPO["UserSkillMasteryRepository"]
    QREPO --> DB[("PostgreSQL")]
    SREPO --> DB
    MREPO --> DB

    classDef client fill:#EDE9FE,stroke:#7056ED,color:#1E1B4B,stroke-width:2px
    classDef api fill:#DBEAFE,stroke:#2563EB,color:#1E3A8A,stroke-width:2px
    classDef repo fill:#DCFCE7,stroke:#16A34A,color:#14532D,stroke-width:2px
    classDef db fill:#FEF3C7,stroke:#D97706,color:#78350F,stroke-width:2px

    class C client
    class CTRL,SVC api
    class QREPO,SREPO,MREPO repo
    class DB db
```

*Notice: Requests flow synchronously from React through the Spring Boot gateway to PostgreSQL without external AI-service calls or Redis caching.*

---

## **3. Design**

**Data**
- `questions`: `id` (UUID PK), `question_text`, `question_type` (`MCQ`), `option_data` (JSONB), `correct_answer`, `explanation`, `difficulty`, `difficulty_parameter` (`DOUBLE PRECISION` via `V35`, `-1.000` / `0.000` / `1.000`), `is_active`
- `question_skills`: `question_id` (FK), `skill_id` (FK) join table linking questions to skills
- `user_skill_mastery`: `id` (UUID PK), `user_id` (FK), `skill_id` (FK), `status` (`LOCKED` / `UNLOCKED`), `mastery_score`, `confidence_score`, `evidence_count` *(unique on `user_id, skill_id`)*
- `assessment_attempts` & `assessment_responses`: Defined in JPA entities (`IN_PROGRESS`, `COMPLETED`, `ABANDONED`) for future IRT attempt tracking; *not written by `AssessmentService` yet*.

```mermaid
flowchart LR
    U["users (PK: id)"] -->|"1 : *"| M["user_skill_mastery (UK: user_id, skill_id)"]
    S["skills (PK: id)"] -->|"1 : *"| M
    Q["questions (PK: id)"] -->|"* : * via question_skills"| S
    U -.->|"1 : * (planned)"| AA["assessment_attempts"]
    AA -.->|"1 : * (planned)"| AR["assessment_responses"]

    classDef core fill:#EDE9FE,stroke:#7056ED,color:#1E1B4B,stroke-width:2px
    classDef mastery fill:#DCFCE7,stroke:#16A34A,color:#14532D,stroke-width:2px
    classDef bank fill:#FEF3C7,stroke:#D97706,color:#78350F,stroke-width:2px
    classDef planned fill:#F1F5F9,stroke:#64748B,color:#334155,stroke-dasharray: 4 4

    class U,S core
    class M mastery
    class Q bank
    class AA,AR planned
```

**API**
- `GET /api/tracks/{trackSlug}/assessment/start?difficulty=BEGINNER`
  - Auth: Authenticated session (`SecurityConfig` `.anyRequest().authenticated()` via HttpOnly `access_token` cookie or `Bearer` JWT)
  - Response: `200 AssessmentStepResponse` (`questionIndex`, `questionNumber`, `totalQuestions`, `completed`, `skill`, `question`, `message`)
- `POST /api/tracks/{trackSlug}/assessment/answers`
  - Auth: Authenticated session + `X-XSRF-TOKEN` for cookie-authenticated requests
  - Request: `{ "questionId": "<uuid>", "selectedAnswer": "B", "difficulty": "BEGINNER" }` *(supports snake_case aliases `question_id`, `selected_answer`)*
  - Response: `200 AnswerResultResponse` (`correct`, `correctAnswer`, `explanation`, `next: AssessmentStepResponse`)

**UI**
- `Assessment.jsx` (`/assessment?track=backend-development`): Displays three states (`start`, `test`, `result`), live `Question X of 12` and `+1/-1` score counter, option highlight feedback (emerald/rose), explanation box, and navigation to `/roadmap`, `/dashboard`, or `/skills`.

**Decisions**
- Chose a **fixed 12-skill ordered list** in `TRACK_ASSESSMENT_SKILLS` over dynamic DB DAG traversal because it guarantees deterministic diagnostic coverage across core backend topics without extra graph queries.
- Chose **stateless step indexing** (`answeredIndex + 1`) over stateful `assessment_attempts` persistence to ship the MVP diagnostic faster while preserving `AssessmentAttempt` entities for full IRT rollout.

---

## **4. Features**

- Track diagnostic start & step sequencing (12 skills for `backend-development`): **[Done]**
- Difficulty normalization (`BEGINNER`/`EASY`/`LOW`, `MEDIUM`/`INTERMEDIATE`/`MID`, `HARD`/`ADVANCED`/`DIFFICULT`) with random pool fallback: **[Done]**
- Case-insensitive answer grading, explanation feedback, and `LOCKED` -> `UNLOCKED` mastery update: **[Done]**
- IRT schema foundations (`difficulty_parameter` in `questions`, `AssessmentAttempt`, `AssessmentResponse` entities): **[Partial]** *(missing: live $\theta$ estimation and DB persistence in `AssessmentService`)*
- Multi-track support beyond `backend-development` & attempt history/resume: **[Planned]**

---

## **5. Flow**

**Main flow**
1. User clicks **Start Test** on `Assessment.jsx`; frontend redirects skill-specific query params (`skillId`/`skill`) to `/milestone-assessment/{id}`.
2. Frontend calls `GET /api/tracks/{trackSlug}/assessment/start?difficulty=BEGINNER` via `apiFetch` (sending HttpOnly `access_token` cookie).
3. `AssessmentService` validates track and user, loads skill `0` (`variables-data-types`), picks a random active question, and returns `AssessmentStepResponse` without `correctAnswer`.
4. User selects an option; frontend calls `POST /api/tracks/{trackSlug}/assessment/answers`.
5. `AssessmentService` grades the answer, unlocks `user_skill_mastery` if correct, and returns `AnswerResultResponse` containing `next` (`answeredIndex + 1`, or `completed: true` at index `12`).

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant FE as Assessment.jsx
    participant API as AssessmentController / Service
    participant DB as PostgreSQL

    rect rgb(237, 233, 254)
        U->>FE: Click "Start Test"
        FE->>API: GET /api/tracks/{trackSlug}/assessment/start?difficulty=BEGINNER
        API->>DB: Fetch Skill[0] & random Question
        DB-->>API: Skill + Question (no answer key)
        API-->>FE: 200 AssessmentStepResponse (1 of 12)
    end

    rect rgb(219, 234, 254)
        U->>FE: Select option (e.g. "B")
        FE->>API: POST /api/tracks/{trackSlug}/assessment/answers
        API->>DB: Lookup Question + linked Skill
        alt Answer is correct
            API->>DB: Upsert user_skill_mastery (status = UNLOCKED)
        end
        API->>DB: Fetch Skill[answeredIndex + 1] & next Question
        API-->>FE: 200 AnswerResultResponse (correct, explanation, next)
    end
```

**Error flows**
- Missing/invalid `questionId`, unlinked skill, or unknown `trackSlug` -> `404 Not Found`
- Invalid `difficulty`, missing `@NotNull`/`@NotBlank` fields, or question outside track -> `400 Bad Request`
- Missing, expired, or anonymous JWT -> `401 Unauthorized` (frontend redirects to `/login`)
- Invalid `option_data` JSON in DB -> Logged as warning; falls back to returning raw string

---

## **6. Technical Details**

**Logic:**
- 12 ordered skills in `backend-development`: `variables-data-types`, `classes-objects`, `list-set-map`, `relational-database-concepts`, `how-internet-works`, `spring-framework-ioc`, `operators-expressions`, `encapsulation`, `hashmap-internals`, `sql-fundamentals`, `client-server-architecture`, `dependency-injection-spring-beans`.
- Grading compares `question.correctAnswer.trim().equalsIgnoreCase(selectedAnswer.trim())`, and `normalizeDifficulty(currentDifficulty, correct)` steps difficulty up/down (`BEGINNER` ↔ `MEDIUM` ↔ `HARD`) for the next question.
- `SkillQuestionService.unlockSkill` only transitions `null` or `LOCKED` rows to `UNLOCKED`; `mastery_score`, `confidence_score`, and `evidence_count` remain `0.0` / `0`.

**Security:**
- Stateless JWT authentication (`jwt.expiration-ms` defaults to `864000000` ms / 10 days) via HttpOnly `access_token` cookie (with `Bearer` fallback) + rotating `refresh_token` cookies (`user_sessions`) and `XSRF-TOKEN` CSRF protection; `SecurityConfig` requires authentication on `/api/tracks/{trackSlug}/assessment/**` (`401` when missing/invalid).
- `AssessmentQuestionDTO` omits `correctAnswer` and `explanation` until `submitAnswer` is called, preventing answer leakage in network responses.

**Errors:**
- `AssessmentService` throws `ResponseStatusException` (`400`, `401`, `404`), serialized with `server.error.include-message=always` and `server.error.include-binding-errors=always`.
- Bean validation (`@Valid`) enforces non-null `questionId` and non-blank `selectedAnswer` on `SubmitAnswerRequest`.

**Edge cases:**
- **Empty difficulty pool:** `pickQuestion` falls back to any active question for the skill; throws `404` if none exist.
- **Duplicate submission / refresh:** Stateless design allows re-submitting a question; `unlockIfLocked` is idempotent once `UNLOCKED`.
- **UI completion state:** Frontend sets `localStorage.setItem("assessment_completed", "true")` and `localStorage.setItem("last_test_score", String(finalScore))` (where `score = correct - wrong`) upon completion.

---

## **7. Limitations and Future Work**

**Not built:**
- True IRT adaptive algorithm (1PL/2PL logistic scoring using `difficulty_parameter` to update learner ability $\theta$ and select the next optimal item).
- Persistence to `assessment_attempts` and `assessment_responses` (blocked by missing `difficulty`, `correct_count`, `wrong_count`, and `score` columns in V1 schema).

**Known issues:**
- Only `backend-development` is mapped in `TRACK_ASSESSMENT_SKILLS`; other tracks return `404`.
- `AssessmentService` picks questions randomly via `ThreadLocalRandom`, so a user cannot resume mid-attempt across page reloads.

**Planned:**
- Add Flyway migration for `assessment_attempts` summary columns and persist attempt/response history *(priority: H)*.
- Implement IRT $\theta$-based adaptive item selection using `questions.difficulty_parameter` *(priority: M)*.
- Externalize `TRACK_ASSESSMENT_SKILLS` to database track configuration *(priority: L)*.

---

## **8. References**

- Code: [AssessmentController.java](../../gateway/src/main/java/com/aiupskillingplatform/controllers/IrtAssessment/AssessmentController.java), [AssessmentService.java](../../gateway/src/main/java/com/aiupskillingplatform/services/assessment/AssessmentService.java), [Assessment.jsx](../../frontend/src/components/assessment/Assessment.jsx)
- Docs: [AssessmentArchitecture.md](./AssessmentArchitecture.md), [FeatureArchitectureGuide.md](../FeatureArchitectureGuide.md), [SystemDesign.md](../SystemDesign.md)
- Migrations & Entities: [V6__questions.sql](../../gateway/src/main/resources/db/migration/V6__questions.sql), [V35__align_questions_difficulty_parameter_type.sql](../../gateway/src/main/resources/db/migration/V35__align_questions_difficulty_parameter_type.sql), [AssessmentAttempt.java](../../gateway/src/main/java/com/aiupskillingplatform/entities/AssessmentAttempt.java)

---

*Maintained by Dev Sharma.*
