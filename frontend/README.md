# octoByte Frontend (`frontend/`)

React 19 + Vite 6 + Tailwind CSS v4 Single-Page Application for the **octoByte AI Upskilling Platform**.

---

## Tech Stack

- **Framework:** React 19 (`react` `^19.0.0`, `react-dom` `^19.0.0`)
- **Routing:** React Router DOM v7 (`react-router-dom` `^7.1.5`) with `lazy()` + `Suspense`
- **Build Tool:** Vite 6 (`vite` `^6.1.0`) with `/api` proxy to `http://127.0.0.1:8080`
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **Graph Visualization:** `@xyflow/react` v13
- **Icons:** `lucide-react`
- **Testing & Linting:** Vitest 3, React Testing Library, `jsdom`, ESLint 9

---

## Routes (`src/App.jsx`)

| Path | Component | Layout | Purpose |
| :--- | :--- | :--- | :--- |
| `/` | `Landing` | Standalone | Marketing landing page (`#home`, `#how-it-works`, `#features`) |
| `/login` | `Login` | Standalone | Email/password login & GitHub OAuth2 sign-in button |
| `/signup` | `Signup` | Standalone | New learner registration (`POST /api/auth/register`) |
| `/oauth2/callback` | `OAuthCallback` | Standalone | Exchanges GitHub OAuth2 `code` via `POST /api/auth/oauth2/exchange` |
| `/dashboard` | `Dashboard` | `AppLayout` | Learner overview cards (last score, assessment, skill graph, roadmap) |
| `/assessment` | `Assessment` | `AppLayout` | 12-skill track diagnostic test (redirects `?skillId=`/`?skill=` to milestone route) |
| `/skills` | `SkillGraph` | `AppLayout` | Interactive React Flow skill DAG with category filters & question preview modal |
| `/roadmap` | `Roadmap` | `AppLayout` | Category → Step → Topic learning roadmap, progress toggles, resources & quiz launch |
| `/MilestoneAssessment`, `/milestone-assessment/:skillId` | `MilestoneAssessment` | `AppLayout` | 8-question skill milestone assessment (`>= 6/8` passes & unlocks skill) |
| `/profile` | `Profile` | `AppLayout` | Displays signed-in learner profile from `localStorage` |
| `/github-connect` | `GitHubConnect` | `AppLayout` | GitHub OAuth connection or manual username linking |
| `*` | `Navigate` | — | Redirects unknown routes to `/` |

---

## Project Structure

```text
frontend/
├── .env                                # Optional VITE_API_BASE_URL override
├── vite.config.js                      # Proxies /api -> http://127.0.0.1:8080; Vitest config
├── package.json
└── src/
    ├── App.jsx                         # Route definitions & lazy loading
    ├── api/
    │   ├── config.js                   # API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api"
    │   ├── auth.js                     # localStorage helpers ("token" and "user")
    │   └── skillQuestions.js           # Cached GET /api/skills/{id}/questions?limit=5
    ├── components/
    │   ├── assessment/
    │   │   ├── Assessment.jsx
    │   │   └── MilestoneAssessment.jsx
    │   ├── auth/
    │   │   ├── Login.jsx
    │   │   ├── Signup.jsx
    │   │   └── OAuthCallback.jsx
    │   ├── dashboard/Dashboard.jsx
    │   ├── github/GitHubConnect.jsx
    │   ├── landing/Landing.jsx
    │   ├── layout/
    │   │   ├── AppLayout.jsx
    │   │   └── Navbar.jsx
    │   ├── profile/profile.jsx
    │   ├── roadmap/
    │   │   ├── roadmap.jsx
    │   │   └── roadmapData.js
    │   └── skillgraph/SkillGraph.jsx
    └── test/
        ├── setup.js
        ├── MilestoneAssessment.test.jsx
        ├── NavbarAndGitHubConnect.test.jsx
        └── SkillGraph.test.jsx
```

---

## Environment & Scripts

By default, `src/api/config.js` falls back to `"/api"`, which `vite.config.js` proxies to `http://127.0.0.1:8080`. To point at a remote or tunnel backend, set `VITE_API_BASE_URL` in `frontend/.env`:

```env
VITE_API_BASE_URL=http://localhost:8080/api
```

Commands (run from `frontend/`):

```bash
npm install       # Install dependencies
npm run dev       # Start Vite dev server on http://localhost:5173
npm run build     # Production build to dist/
npm run preview   # Preview production build
npm test          # Run Vitest unit/component tests
npm run lint      # Run ESLint
```
