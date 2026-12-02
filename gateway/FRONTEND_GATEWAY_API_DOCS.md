# Gateway API Documentation for Frontend Team

Welcome to the API specification for the **AI Upskilling Platform Gateway**. This document details all available REST endpoints, request/response models, authentication flows, error structures, and ready-to-use TypeScript/JavaScript `fetch` examples.

---

## 1. General Architecture & Conventions

### Base URL
- **Local Development**: `http://localhost:8080` (or `http://127.0.0.1:8080`)
- **Configurable Port**: Driven by `SERVER_PORT` environment variable (defaults to `8080`).

### Authentication Scheme
- **Standard**: JWT (JSON Web Token) in HTTP `Authorization` Header.
- **Header Format**:
  ```http
  Authorization: Bearer <your_jwt_access_token>
  ```
- **Token Type**: Returned as `"Bearer"` upon successful login (`/api/auth/login`) or GitHub OAuth2 exchange (`/api/auth/oauth2/exchange`).
- **Token Expiry**: Default in `application.properties` is 10 days (`864,000,000` ms); `.env.example` configures 24 hours (`86,400,000` ms).
- **Frontend Storage Key**: `localStorage.getItem('token')` (see `frontend/src/api/auth.js`).

### CORS Policy
- Allowed Origins: `http://localhost:*`, `http://127.0.0.1:*` (supports credentialed cross-origin requests).
- Allowed Methods: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`.
- Exposed Headers: `Authorization`.

### Standard Error Response Format
When any DAG/dependency/validation or standard business exception occurs, the server responds with:

```json
{
  "timestamp": "2026-11-10T15:48:22.123Z",
  "status": 400,
  "error": "Bad Request",
  "message": "Detailed error message describing what went wrong",
  "path": "/api/dependencies",
  "validationErrors": {
    "prerequisiteSkillId": "Prerequisite skill ID is required"
  }
}
```

---

## 2. API Endpoint Matrix

| Method | Endpoint | Auth Required | Roles | Description |
| :--- | :--- | :---: | :---: | :--- |
| `GET` | `/api/health` | No | Any | System health check |
| `POST` | `/api/auth/register` | No | Any | User registration (`Role.USER`) |
| `POST` | `/api/auth/login` | No | Any | User login & JWT issuance |
| `GET` | `/oauth2/authorization/github` | No | Any | Initiate GitHub OAuth2 login flow |
| `POST` | `/api/auth/oauth2/exchange` | Session | Any | Exchange one-time OAuth2 code for JWT & user profile |
| `GET` | `/api/tracks/{trackId}/graph` | No | Any | Get static skill DAG for a track |
| `GET` | `/api/tracks/{trackSlug}/assessment/start` | **Yes** (Service) | Any Authenticated | Start diagnostic assessment / get 1st question |
| `POST` | `/api/tracks/{trackSlug}/assessment/answers` | **Yes** (Service) | Any Authenticated | Submit assessment answer & progress |
| `GET` | `/api/progress/tracks/{trackId}/graph` | **Yes** | Any Authenticated | Get personalized DAG with user mastery |
| `GET` | `/api/dependencies/skills/{skillId}/prerequisites` | **Yes** | Any Authenticated | Fetch active prerequisite skills for a skill |
| `GET` | `/api/skills/{skillId}/questions` | **Yes** | Any Authenticated | Fetch active milestone preview questions (`?limit=5`) |
| `GET` | `/api/roadmaps/skills/{skillId}` | No | Any | Get static skill roadmap & nodes for a skill |
| `GET` | `/api/roadmaps/nodes/{nodeId}` | No | Any | Get details of a single skill roadmap node |
| `GET` | `/api/roadmap` | **Yes** | Any Authenticated | Get full static roadmap structure (categories, steps, topics) |
| `GET` | `/api/roadmap/progress` | **Yes** | Any Authenticated | Get user's completed static roadmap topic keys |
| `PUT` | `/api/roadmap/progress/{topicKey}` | **Yes** | Any Authenticated | Mark a static roadmap topic done or not done |
| `GET` | `/api/roadmap/topics/{topicKey}/resources` | **Yes** | Any Authenticated | Get curated learning resources for a topic |
| `POST` | `/api/milestones/start` | **Yes** | Any Authenticated | Start or resume an 8-question skill milestone test |
| `GET` | `/api/milestones/{attemptId}` | **Yes** | Any Authenticated | Fetch milestone test questions & saved answers |
| `PATCH` | `/api/milestones/{attemptId}/answers/{questionId}` | **Yes** | Any Authenticated | Save an answer (`A`/`B`/`C`/`D`) during a milestone attempt |
| `POST` | `/api/milestones/{attemptId}/submit` | **Yes** | Any Authenticated | Grade milestone attempt (auto-generates revision plan if failed) |
| `POST` | `/api/revision-roadmaps/milestone-failed` | **Yes** | Any Authenticated | Generate or idempotently fetch AI revision plan for a failed milestone |
| `GET` | `/api/revision-roadmaps/me` | **Yes** | Any Authenticated | Fetch user's AI milestone-failure revision adaptations |
| `PATCH` | `/api/revision-roadmaps/{adaptationId}/checklist` | **Yes** | Any Authenticated | Toggle a checklist item and recalculate `percentComplete` |

---

## 3. Endpoints Breakdown & Usage

---

### 3.1. Health Check

#### `GET /api/health`
Check if the gateway service is online and running.

- **Authentication**: None
- **Response Status**: `200 OK`
- **Response Body**:
  ```text
  The server is live
  ```

#### Fetch Call
```typescript
export async function checkServerHealth(): Promise<string> {
  const response = await fetch('http://localhost:8080/api/health');
  if (!response.ok) {
    throw new Error(`Health check failed: ${response.status}`);
  }
  return response.text();
}
```

---

### 3.2. Authentication

#### `POST /api/auth/register`
Register a new user account.

- **Authentication**: None
- **Headers**: `Content-Type: application/json`
- **Request Body**:
  ```json
  {
    "email": "user@example.com",
    "password": "Password123!",
    "fullName": "Jane Doe"
  }
  ```
  - `email`: Required, valid email format, max 255 chars.
  - `password`: Required, min 8 chars, max 72 chars.
  - `fullName`: Required, non-blank, max 100 chars.

- **Success Response**: `201 Created` (`409 Conflict` if email already registered)
  ```json
  {
    "id": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
    "email": "user@example.com",
    "fullName": "Jane Doe",
    "username": null,
    "role": "USER"
  }
  ```

#### Fetch Call
```typescript
interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
}

interface UserResponse {
  id: string;
  email: string;
  fullName: string;
  username: string | null;
  role: 'USER' | 'ADMIN';
}

export async function register(payload: RegisterPayload): Promise<UserResponse> {
  const response = await fetch('http://localhost:8080/api/auth/register', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.message || 'Registration failed');
  }

  return response.json();
}
```

---

#### `POST /api/auth/login`
Authenticate existing user and obtain a JWT token.

- **Authentication**: None
- **Headers**: `Content-Type: application/json`
- **Request Body**:
  ```json
  {
    "email": "user@example.com",
    "password": "Password123!"
  }
  ```
- **Success Response**: `200 OK` (`401 Unauthorized` if invalid credentials or passwordless GitHub account)
  ```json
  {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyQGV4YW1wbGUuY29tIi...",
    "tokenType": "Bearer",
    "user": {
      "id": "e7c2e0b1-4f32-4d2a-92b1-52643a60a7d9",
      "email": "user@example.com",
      "fullName": "Jane Doe",
      "username": null,
      "role": "USER"
    }
  }
  ```

#### Fetch Call
```typescript
interface LoginPayload {
  email: string;
  password: string;
}

interface AuthResponse {
  accessToken: string;
  tokenType: string;
  user: UserResponse;
}

export async function login(payload: LoginPayload): Promise<AuthResponse> {
  const response = await fetch('http://localhost:8080/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.message || 'Invalid credentials');
  }

  const data: AuthResponse = await response.json();
  // Persist token in localStorage
  localStorage.setItem('token', data.accessToken);
  return data;
}
```

---

#### `GET /oauth2/authorization/github` & `POST /api/auth/oauth2/exchange`
GitHub OAuth2 login redirects the browser to `http://localhost:8080/oauth2/authorization/github`. On success, `GitHubOAuth2SuccessHandler` stores a single-use exchange code (120s TTL) in the HTTP session and redirects to `${app.oauth2.redirect-uri}?code=<uuid>` (default `http://localhost:5173/oauth2/callback`). The SPA exchanges the code using `credentials: 'include'`:

- **Authentication**: Session cookie (`credentials: 'include'`)
- **Request Body**:
  ```json
  {
    "code": "550e8400-e29b-41d4-a716-446655440000"
  }
  ```
- **Success Response**: `200 OK` — returns `AuthResponse` (`accessToken`, `tokenType: "Bearer"`, `user`).

#### Fetch Call
```typescript
export async function exchangeGitHubOAuthCode(code: string): Promise<AuthResponse> {
  const response = await fetch('http://localhost:8080/api/auth/oauth2/exchange', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ code }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || 'GitHub login failed');
  }

  return response.json();
}
```

---

### 3.3. Skill DAG & Graph

#### `GET /api/tracks/{trackId}/graph`
Get the static Directed Acyclic Graph (nodes and edges) for a learning track.

- **Authentication**: None (Public)
- **Path Parameters**:
  - `trackId` (UUID): The unique ID of the track.
- **Success Response**: `200 OK` *(For the public graph, `status` and `masteryScore` are `null`.)*
  ```json
  {
    "trackId": "10000000-0000-0000-0000-000000000001",
    "nodes": [
      {
        "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
        "name": "Variables and Data Types",
        "slug": "variables-data-types",
        "difficultyLevel": "BEGINNER",
        "sortOrder": 1,
        "categoryName": "Programming Fundamentals (Java)",
        "status": null,
        "masteryScore": null
      },
      {
        "id": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
        "name": "Classes and Objects",
        "slug": "classes-objects",
        "difficultyLevel": "BEGINNER",
        "sortOrder": 1,
        "categoryName": "Object-Oriented Programming and Java",
        "status": null,
        "masteryScore": null
      }
    ],
    "edges": [
      {
        "prerequisiteSkillId": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
        "dependentSkillId": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e"
      }
    ]
  }
  ```

#### Fetch Call
```typescript
interface SkillGraphNode {
  id: string;
  name: string;
  slug: string;
  difficultyLevel: string;
  sortOrder: number;
  categoryName: string | null;
  status: string | null;
  masteryScore: number | null;
}

interface SkillGraphEdge {
  prerequisiteSkillId: string;
  dependentSkillId: string;
}

interface SkillGraphResponse {
  trackId: string;
  nodes: SkillGraphNode[];
  edges: SkillGraphEdge[];
}

export async function getTrackInitialGraph(trackId: string): Promise<SkillGraphResponse> {
  const response = await fetch(`http://localhost:8080/api/tracks/${trackId}/graph`);
  if (!response.ok) {
    throw new Error(`Failed to load track graph: ${response.status}`);
  }
  return response.json();
}
```

---

#### `GET /api/progress/tracks/{trackId}/graph`
Get the personalized DAG for the logged-in user, merging `user_skill_mastery` (`status` defaults to `"LOCKED"`, `masteryScore` defaults to `0.0`).

- **Authentication**: Required (`Bearer <token>`)
- **Path Parameters**:
  - `trackId` (UUID): The unique ID of the track.
- **Success Response**: `200 OK`
  ```json
  {
    "trackId": "10000000-0000-0000-0000-000000000001",
    "nodes": [
      {
        "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
        "name": "Variables and Data Types",
        "slug": "variables-data-types",
        "difficultyLevel": "BEGINNER",
        "sortOrder": 1,
        "categoryName": "Programming Fundamentals (Java)",
        "status": "UNLOCKED",
        "masteryScore": 87.5
      },
      {
        "id": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
        "name": "Classes and Objects",
        "slug": "classes-objects",
        "difficultyLevel": "BEGINNER",
        "sortOrder": 1,
        "categoryName": "Object-Oriented Programming and Java",
        "status": "LOCKED",
        "masteryScore": 0.0
      }
    ],
    "edges": [
      {
        "prerequisiteSkillId": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
        "dependentSkillId": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e"
      }
    ]
  }
  ```

#### Fetch Call
```typescript
export async function getPersonalizedGraph(trackId: string): Promise<SkillGraphResponse> {
  const token = localStorage.getItem('token');
  const response = await fetch(`http://localhost:8080/api/progress/tracks/${trackId}/graph`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.message || 'Failed to fetch user progress graph');
  }

  return response.json();
}
```

---

### 3.4. Onboarding Diagnostic Assessment

The assessment flow evaluates a 12-skill diagnostic sequence for `backend-development` and unlocks skills (`LOCKED` -> `UNLOCKED`) on correct answers.

#### `GET /api/tracks/{trackSlug}/assessment/start`
Start an assessment for a track and return the first question.

- **Authentication**: Required (`Bearer <token>` — enforced by `AssessmentService.currentUser(auth)`, returning `401 Unauthorized` if anonymous/missing).
- **Path Parameters**:
  - `trackSlug` (string): e.g. `backend-development`.
- **Query Parameters**:
  - `difficulty` (Optional, defaults to `"BEGINNER"`): Accepts `BEGINNER`/`EASY`/`LOW`, `MEDIUM`/`INTERMEDIATE`/`MID`, or `HARD`/`ADVANCED`/`DIFFICULT`.
- **Success Response**: `200 OK`
  ```json
  {
    "questionIndex": 0,
    "questionNumber": 1,
    "totalQuestions": 12,
    "completed": false,
    "skill": {
      "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
      "name": "Variables and Data Types",
      "slug": "variables-data-types",
      "categoryName": "Programming Fundamentals (Java)",
      "categoryId": "20000000-0000-0000-0000-000000000001",
      "status": "LOCKED"
    },
    "question": {
      "id": "99887766-5544-3322-1100-aabbccddeeff",
      "text": "Which of the following data types in Java is 64-bit?",
      "type": "MCQ",
      "options": { "A": "int", "B": "long", "C": "short", "D": "byte" },
      "difficulty": "BEGINNER"
    },
    "message": "Question 1 of 12"
  }
  ```

#### Fetch Call
```typescript
interface AssessmentSkill {
  id: string;
  name: string;
  slug: string;
  categoryName: string | null;
  categoryId: string | null;
  status: string;
}

interface AssessmentQuestion {
  id: string;
  text: string;
  type: string;
  options: Record<string, string> | string[] | string;
  difficulty: string;
}

interface AssessmentStepResponse {
  questionIndex: number;
  questionNumber: number;
  totalQuestions: number;
  completed: boolean;
  skill: AssessmentSkill | null;
  question: AssessmentQuestion | null;
  message: string | null;
}

export async function startAssessment(
  trackSlug: string,
  difficulty: string = 'BEGINNER'
): Promise<AssessmentStepResponse> {
  const token = localStorage.getItem('token');
  const response = await fetch(
    `http://localhost:8080/api/tracks/${trackSlug}/assessment/start?difficulty=${encodeURIComponent(difficulty)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Assessment start failed: ${response.status}`);
  }

  return response.json();
}
```

---

#### `POST /api/tracks/{trackSlug}/assessment/answers`
Submit an answer to the current question. Evaluates correctness, unlocks the skill in `user_skill_mastery` if correct, and returns the next question or completion signal.

- **Authentication**: Required (`Bearer <token>` — enforced by `AssessmentService.currentUser(auth)`).
- **Path Parameters**:
  - `trackSlug` (string): e.g. `backend-development`.
- **Request Body**:
  ```json
  {
    "questionId": "99887766-5544-3322-1100-aabbccddeeff",
    "selectedAnswer": "B",
    "difficulty": "BEGINNER"
  }
  ```
  *(Note: Supports camelCase `questionId`/`selectedAnswer` or aliases `question_id`/`selected_answer`/`answer`)*.

- **Success Response**: `200 OK`
  ```json
  {
    "correct": true,
    "correctAnswer": "B",
    "explanation": "In Java, a long is a signed 64-bit two's complement integer.",
    "next": {
      "questionIndex": 1,
      "questionNumber": 2,
      "totalQuestions": 12,
      "completed": false,
      "skill": {
        "id": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
        "name": "Classes and Objects",
        "slug": "classes-objects",
        "categoryName": "Object-Oriented Programming and Java",
        "categoryId": "20000000-0000-0000-0000-000000000002",
        "status": "LOCKED"
      },
      "question": {
        "id": "44556677-8899-0011-2233-445566778899",
        "text": "What is an instance of a class called?",
        "type": "MCQ",
        "options": { "A": "Variable", "B": "Object", "C": "Method", "D": "Interface" },
        "difficulty": "BEGINNER"
      },
      "message": "Question 2 of 12"
    }
  }
  ```

- **When Assessment Finishes**:
  ```json
  {
    "correct": true,
    "correctAnswer": "B",
    "explanation": "...",
    "next": {
      "questionIndex": 12,
      "questionNumber": 12,
      "totalQuestions": 12,
      "completed": true,
      "skill": null,
      "question": null,
      "message": "Assessment completed successfully."
    }
  }
  ```

#### Fetch Call
```typescript
interface SubmitAnswerPayload {
  questionId: string;
  selectedAnswer: string;
  difficulty?: string;
}

interface AnswerResultResponse {
  correct: boolean;
  correctAnswer: string;
  explanation: string;
  next: AssessmentStepResponse;
}

export async function submitAssessmentAnswer(
  trackSlug: string,
  payload: SubmitAnswerPayload
): Promise<AnswerResultResponse> {
  const token = localStorage.getItem('token');
  const response = await fetch(
    `http://localhost:8080/api/tracks/${trackSlug}/assessment/answers`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }
  );

  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.message || 'Failed to submit answer');
  }

  return response.json();
}
```

---

### 3.5. Skill Dependencies & Prerequisites

#### `GET /api/dependencies/skills/{skillId}/prerequisites`
Get the list of active prerequisite skills that must be learned before the given skill.

- **Authentication**: Required (`Bearer <token>`)
- **Path Parameters**:
  - `skillId` (UUID): ID of target skill.
- **Success Response**: `200 OK`
  ```json
  [
    {
      "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
      "name": "Variables and Data Types",
      "slug": "variables-data-types",
      "description": "Understand Java variables, primitive data types, reference types, type conversion and type casting.",
      "difficultyLevel": "BEGINNER",
      "sortOrder": 1,
      "active": true
    }
  ]
  ```

#### Fetch Call
```typescript
interface SkillResponse {
  id: string;
  name: string;
  slug: string;
  description: string;
  difficultyLevel: string;
  sortOrder: number;
  active: boolean;
}

export async function getSkillPrerequisites(skillId: string): Promise<SkillResponse[]> {
  const token = localStorage.getItem('token');
  const response = await fetch(`http://localhost:8080/api/dependencies/skills/${skillId}/prerequisites`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to load prerequisites: ${response.status}`);
  }

  return response.json();
}
```

---

### 3.6. Skill Roadmaps & Skill Preview Questions

#### `GET /api/roadmaps/skills/{skillId}`
Get the active skill roadmap and ordered nodes for a specific skill.

- **Authentication**: None (Public — `/api/roadmaps/**` is permitted in `SecurityConfig`)
- **Path Parameters**:
  - `skillId` (UUID): ID of the skill.
- **Success Response**: `200 OK`
  ```json
  {
    "roadmapId": "60000000-0000-0000-0000-000000000001",
    "skillId": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
    "skillName": "Variables and Data Types",
    "skillSlug": "variables-data-types",
    "title": "Variables and Data Types Roadmap",
    "description": "Roadmap for mastering Java variables, primitives, references, and type casting.",
    "version": 1,
    "nodes": [
      {
        "id": "70000000-0000-0000-0000-000000000001",
        "parentNodeId": null,
        "title": "Primitives",
        "description": "int, double, boolean, char",
        "slug": null,
        "sequenceOrder": 1,
        "prerequisites": [],
        "resources": []
      }
    ]
  }
  ```

#### `GET /api/roadmaps/nodes/{nodeId}`
Get details for a single skill roadmap node.

- **Authentication**: None (Public)
- **Path Parameters**:
  - `nodeId` (UUID): ID of the roadmap node.
- **Success Response**: `200 OK` — returns a `RoadmapNodeResponseDTO` object (same structure as an item in `nodes` above).

#### `GET /api/skills/{skillId}/questions`
Fetch active preview questions from `milestone_questions` for a skill (used by the Skill Graph quick-preview modal).

- **Authentication**: Required (`Bearer <token>`)
- **Path Parameters**:
  - `skillId` (UUID or slug): Skill UUID or slug (e.g. `variables-data-types`).
- **Query Parameters**:
  - `limit` (Optional, default `5`): Maximum number of questions to return (capped to available active questions).
- **Success Response**: `200 OK`
  ```json
  [
    {
      "id": "11111111-2222-3333-4444-555555555555",
      "questionText": "Which Java primitive type occupies 8 bytes (64 bits) and stores signed whole numbers?",
      "options": { "A": "short", "B": "long", "C": "double", "D": "int" },
      "difficulty": "BEGINNER"
    }
  ]
  ```

---

### 3.7. Static Roadmap Page (`/api/roadmap`)

These endpoints serve the PostgreSQL-backed learning roadmap curriculum, topic completion tracking, and curated resources.

#### 3.7.1. Get Roadmap Structure
#### `GET /api/roadmap`
- **Authentication**: Required (`Bearer <JWT>`)
- **Success Response**: `200 OK`
  ```json
  {
    "categories": [
      {
        "id": 1,
        "title": "Programming Fundamentals",
        "steps": [
          {
            "id": 1,
            "title": "Variables and Data Types",
            "topics": [
              {
                "id": "1-0",
                "name": "Primitives",
                "points": ["int", "double", "boolean", "char"]
              }
            ]
          }
        ]
      }
    ]
  }
  ```

#### 3.7.2. Get User's Completed Topics
#### `GET /api/roadmap/progress`
- **Authentication**: Required (`Bearer <JWT>`)
- **Success Response**: `200 OK`
  ```json
  {
    "completed": ["1-0", "1-1"]
  }
  ```

#### 3.7.3. Mark Topic Done / Not Done
#### `PUT /api/roadmap/progress/{topicKey}`
- **Authentication**: Required (`Bearer <JWT>`)
- **Request Body**:
  ```json
  {
    "done": true
  }
  ```
- **Success Response**: `200 OK` — returns updated `{ "completed": [...] }`.

#### 3.7.4. Get Topic Resources
#### `GET /api/roadmap/topics/{topicKey}/resources?type={type}`
- **Authentication**: Required (`Bearer <JWT>`)
- **Query Parameters**:
  - `type` *(optional)*: `"all"` (default), `"videos"` (or `"video"`, `"youtube"`), `"docs"` (or `"doc"`, `"documentation"`), `"courses"` (or `"course"`, `"online_resource"`).
- **Success Response**: `200 OK`
  ```json
  [
    {
      "title": "Oracle Java Primitive Data Types",
      "url": "https://docs.oracle.com/javase/tutorial/java/nutsandbolts/datatypes.html"
    }
  ]
  ```

---

### 3.8. Skill Milestone Tests (`/api/milestones`)

Each skill has an 8-question milestone test (`PASS_SCORE_THRESHOLD = 6` out of `8`).
- Passing (`score >= 6`) unlocks/updates the skill in `user_skill_mastery`.
- Failing (`score < 6`) automatically triggers `roadmap-service` in the background/request flow to generate a targeted conceptual recovery plan (`MilestoneAdaptation`).

#### 3.8.1. Start or Resume a Milestone Test
#### `POST /api/milestones/start`
- **Authentication**: Required (`Bearer <JWT>`)
- **Request Body** (supply `skillSlug`, `skillId`, or `nodeId`):
  ```json
  {
    "skillSlug": "variables-data-types"
  }
  ```
- **Success Response**: `200 OK`
  ```json
  {
    "attemptId": "e88e4f06-71e6-4ad5-9b36-7e37524ad636",
    "skillId": "e11c507f-eb23-4419-8b74-566de3f89d0b",
    "skillSlug": "variables-data-types",
    "skillName": "Variables and Data Types",
    "nodeId": null,
    "attemptNumber": 1,
    "totalQuestions": 8,
    "status": "IN_PROGRESS"
  }
  ```

#### 3.8.2. Get Milestone Questions
#### `GET /api/milestones/{attemptId}`
- **Authentication**: Required (`Bearer <JWT>`)
- **Success Response**: `200 OK`
  ```json
  {
    "attemptId": "e88e4f06-71e6-4ad5-9b36-7e37524ad636",
    "status": "IN_PROGRESS",
    "totalQuestions": 8,
    "questions": [
      {
        "questionId": "11111111-2222-3333-4444-555555555555",
        "questionOrder": 1,
        "questionText": "What is the result of byte b = 1; b = b + 1;?",
        "options": {
          "A": "2",
          "B": "Compile-time error",
          "C": "Runtime exception",
          "D": "1"
        },
        "selectedAnswer": null
      }
    ]
  }
  ```

#### 3.8.3. Save Answer
#### `PATCH /api/milestones/{attemptId}/answers/{questionId}`
- **Authentication**: Required (`Bearer <JWT>`)
- **Request Body** (`selectedAnswer` must match `^[A-Da-d]$`):
  ```json
  {
    "selectedAnswer": "B"
  }
  ```
- **Success Response**: `200 OK`
  ```json
  {
    "attemptId": "e88e4f06-71e6-4ad5-9b36-7e37524ad636",
    "questionId": "11111111-2222-3333-4444-555555555555",
    "selectedAnswer": "B",
    "saved": true
  }
  ```

#### 3.8.4. Submit Milestone Attempt
#### `POST /api/milestones/{attemptId}/submit`
- **Authentication**: Required (`Bearer <JWT>`)
- **Success Response**: `200 OK`
  ```json
  {
    "attemptId": "e88e4f06-71e6-4ad5-9b36-7e37524ad636",
    "status": "COMPLETED",
    "totalQuestions": 8,
    "correctAnswers": 4,
    "incorrectAnswers": 4,
    "score": 4,
    "passed": false
  }
  ```
  *(Note: When `passed` is `false`, the gateway automatically triggers `roadmap-service` to generate and store an `ACTIVE` revision plan in MongoDB. Generation errors are isolated so the milestone submission still returns `200 OK`.)*

---

### 3.9. Adaptive Revision Roadmaps (`/api/revision-roadmaps`, Node.js Service Integration)

These endpoints expose the Gemini-powered **milestone-failure recovery plans** stored in MongoDB by `roadmap-service`, proxied securely through the Spring Boot Gateway.
- **Frontend responsibility**: Always call the Gateway (`/api/revision-roadmaps/**`) with `Authorization: Bearer <JWT>`. Never call port `3000` directly.
- **Gateway responsibility**: Validates the JWT, resolves the authenticated `userId`, enriches failed attempts with wrong questions and existing static topic/URL exclusions from PostgreSQL, and forwards `x-internal-secret` to `roadmap-service`.

---

#### 3.9.1. Generate or Fetch Revision Plan for a Failed Milestone
#### `POST /api/revision-roadmaps/milestone-failed`
Explicitly generates (or idempotently returns if already generated for that `attemptId` / `requestId`) a targeted recovery plan for a failed milestone attempt.

- **Authentication**: Required (`Bearer <JWT>`)
- **Request Body** (provide `attemptId`, `skillId`, or `skillSlug`; `requestId` is optional for client idempotency):
  ```json
  {
    "attemptId": "e88e4f06-71e6-4ad5-9b36-7e37524ad636",
    "requestId": "req-milestone-fail-001"
  }
  ```
- **Success Response**: `201 Created` (newly generated) or `200 OK` (idempotent repeat for existing `attemptId` / `requestId`)
  ```json
  {
    "success": true,
    "data": {
      "_id": "6b0dc7aeab0bf3e7e6a8e845",
      "userId": "ca2b1a36-ad4f-445e-87bf-c760b2a2d8a3",
      "skillId": "e11c507f-eb23-4419-8b74-566de3f89d0b",
      "skillSlug": "loops",
      "skillName": "Loops",
      "attemptId": "e88e4f06-71e6-4ad5-9b36-7e37524ad636",
      "requestId": null,
      "score": 0,
      "totalQuestions": 8,
      "status": "ACTIVE",
      "percentComplete": 0,
      "summary": "Targeted diagnostic summary of weak concepts...",
      "topics": [
        {
          "topicId": "topic-1",
          "name": "For vs While vs Do-While Semantics",
          "reason": "Reinforce loop termination and entry conditions.",
          "keyPoints": [
            "do-while executes the body at least once before evaluating the condition."
          ],
          "resources": [
            {
              "title": "Java Loops Guide",
              "url": "https://docs.oracle.com/javase/tutorial/java/nutsandbolts/for.html",
              "type": "documentation",
              "platform": "Oracle Docs",
              "description": "Official guide on for and enhanced for loops."
            }
          ]
        }
      ],
      "checklist": [
        {
          "itemId": "check-1",
          "topicId": "topic-1",
          "task": "Trace a do-while loop where the initial condition is false.",
          "completed": false
        }
      ],
      "generation": {
        "model": "gemini-2.5-flash",
        "promptVersion": "milestone-adaptation-v1",
        "createdAt": "2026-11-30T18:59:50.000Z"
      },
      "createdAt": "2026-11-30T18:59:50.000Z",
      "updatedAt": "2026-11-30T18:59:50.000Z"
    }
  }
  ```

- **Example Fetch**:
  ```typescript
  export async function generateRevisionRoadmap(
    token: string,
    payload: { attemptId?: string; skillId?: string; skillSlug?: string; requestId?: string }
  ) {
    const res = await fetch('http://localhost:8080/api/revision-roadmaps/milestone-failed', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`Revision generation failed: ${res.status}`);
    return res.json();
  }
  ```

---

#### 3.9.2. Get My Revision Roadmaps
#### `GET /api/revision-roadmaps/me`
Retrieves the authenticated user's milestone-failure adaptations.

- **Authentication**: Required (`Bearer <JWT>`)
- **Query Parameters** (all optional):
  - `skillSlug`: Returns a **single object** in `data` (latest matching adaptation), or `404` if none exists.
  - `skillId`: Returns a **single object** in `data`, or `404` if none exists.
  - `includeArchived`: `"true"` to include `ARCHIVED` adaptations alongside `ACTIVE` ones (default filters to `ACTIVE` only).
  - When neither `skillSlug` nor `skillId` is supplied, `data` is an **array** (`[]` if none exist).

- **Example Fetch**:
  ```typescript
  export async function getMyRevisionRoadmaps(
    token: string,
    params?: { skillSlug?: string; skillId?: string; includeArchived?: boolean }
  ) {
    const search = new URLSearchParams();
    if (params?.skillSlug) search.set('skillSlug', params.skillSlug);
    if (params?.skillId) search.set('skillId', params.skillId);
    if (params?.includeArchived) search.set('includeArchived', 'true');
    const qs = search.toString() ? `?${search.toString()}` : '';

    const res = await fetch(`http://localhost:8080/api/revision-roadmaps/me${qs}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Failed to load revision roadmaps: ${res.status}`);
    return res.json();
  }
  ```

---

#### 3.9.3. Toggle Revision Checklist Item
#### `PATCH /api/revision-roadmaps/{adaptationId}/checklist`
Marks a remediation checklist item completed or incomplete and recalculates `percentComplete` (`0`–`100`).

- **Authentication**: Required (`Bearer <JWT>`)
- **Path Variable**:
  - `adaptationId`: MongoDB `_id` (24-char ObjectId) of the `MilestoneAdaptation`.
- **Request Body**:
  ```json
  {
    "itemId": "check-1",
    "completed": true
  }
  ```
- **Success Response**: `200 OK` — returns `{ "success": true, "data": { ...updated adaptation with new percentComplete... } }`.

- **Example Fetch**:
  ```typescript
  export async function updateRevisionChecklistItem(
    token: string,
    adaptationId: string,
    itemId: string,
    completed: boolean
  ) {
    const res = await fetch(`http://localhost:8080/api/revision-roadmaps/${adaptationId}/checklist`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ itemId, completed })
    });
    if (!res.ok) throw new Error(`Checklist update failed: ${res.status}`);
    return res.json();
  }
  ```

---

## 4. Frontend Universal API Client (Recommended Setup)

To avoid writing boilerplate headers in every component, here is a clean and reusable API helper module (`apiClient.ts`):

```typescript
// src/api/apiClient.ts

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

export interface RequestOptions extends RequestInit {
  requiresAuth?: boolean;
}

export async function apiClient<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { requiresAuth = true, headers = {}, ...rest } = options;
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;

  const requestHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string>),
  };

  if (requiresAuth && token) {
    requestHeaders['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...rest,
    headers: requestHeaders,
  });

  if (response.status === 204) {
    return {} as T;
  }

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({ message: response.statusText }));
    throw new Error(errorBody.message || `HTTP error ${response.status}`);
  }

  return response.json();
}
```

### Example Usage with the Client:
```typescript
// 1. Login
const auth = await apiClient<AuthResponse>('/auth/login', {
  method: 'POST',
  requiresAuth: false,
  body: JSON.stringify({ email: 'user@test.com', password: 'secretpassword' }),
});
localStorage.setItem('token', auth.accessToken);

// 2. Fetch Progress Graph
const graph = await apiClient<SkillGraphResponse>(`/progress/tracks/${trackId}/graph`);

// 3. Submit Assessment
const nextStep = await apiClient<AnswerResultResponse>(`/tracks/backend-development/assessment/answers`, {
  method: 'POST',
  body: JSON.stringify({
    questionId: currentQuestionId,
    selectedAnswer: 'B',
  }),
});
```

---

## 5. HTTP Status Code Cheat Sheet

| Code | Meaning | Typical Scenario |
| :--- | :--- | :--- |
| `200 OK` | Successful retrieval / update | Graph queries, health check, logins, assessments, milestone grading |
| `201 Created` | Resource created successfully | User registration, new AI revision adaptation |
| `400 Bad Request`| Malformed request or validation failure | Missing fields, invalid UUID, invalid milestone answer option |
| `401 Unauthorized` | Missing, invalid, or expired JWT | Accessing protected routes without valid `Bearer` token or expired OAuth code |
| `403 Forbidden` | Authenticated but insufficient permissions | Accessing another user's milestone attempt or `ADMIN`-only routes |
| `404 Not Found` | Resource doesn't exist | Skill ID, Track ID, Topic key, or Attempt ID not found |
| `409 Conflict` | Conflict with current state | Email already registered on `/api/auth/register` |
| `500 Server Error` | Unhandled backend exception | Database connection error |
| `502 Bad Gateway` | Upstream AI / `roadmap-service` failure | `roadmap-service` unreachable, timed out, or Gemini failed |

