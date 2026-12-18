# octoByte Frontend (`frontend/`)

React 19 + Vite 6 + Tailwind CSS v4 Single-Page Application for the **octoByte AI Upskilling Platform**.

---

## Tech Stack

- **Framework:** React 19 (`react` `^19.0.0`, `react-dom` `^19.0.0`)
- **Routing:** React Router DOM v7 (`react-router-dom` `^7.1.5`) with `lazy()` + `Suspense`
- **Build Tool:** Vite 6 (`vite` `^6.1.0`) with `/api` proxy to `http://localhost:8080` (`cookieDomainRewrite: "localhost"`)
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **Graph Visualization:** `@xyflow/react` v13 (`^13.0.1`) + `@dagrejs/dagre` (`^3.1.4`)
- **Code Editor:** `@monaco-editor/react` (`^4.7.0`)
- **Icons:** `lucide-react` (`^1.67.0`)
- **Testing & Linting:** Vitest 3 (`^3.0.5`), React Testing Library (`^16.2.0`), `jsdom` (`^26.0.0`), ESLint 9 (`^9.19.0`)

---

## Routes (`src/App.jsx`)

| Path | Component | Layout | Purpose |
| :--- | :--- | :--- | :--- |
| `/` | `Landing` | Standalone | Marketing landing page (`#home`, `#how-it-works`, `#features`) |
| `/login` | `Login` | Standalone | Email/password login & GitHub OAuth2 sign-in button |
| `/signup` | `Signup` | Standalone | New learner registration (`POST /api/auth/register`) |
| `/oauth2/callback` | `OAuthCallback` | Standalone | Exchanges GitHub OAuth2 `code` via `POST /api/auth/oauth2/exchange` for HttpOnly cookies |
| `/coding-workspace/:skillId` | `CodingWorkspace` | Standalone | Full-screen coding practice workspace (`GET /api/roadmap/questions`, Monaco editor) |
| `/dashboard` | `Dashboard` | `AppLayout` | Learner overview cards (last score, assessment, skill graph, roadmap) |
| `/assessment` | `Assessment` | `AppLayout` | 12-skill track diagnostic test (redirects `?skillId=`/`?skill=` to milestone route) |
| `/skills` | `SkillGraph` | `AppLayout` | Interactive React Flow skill DAG with category filter, roadmap jump & 5-question Quick Test |
| `/roadmap` | `Roadmap` | `AppLayout` | Category → Step → Topic learning roadmap, progress toggles, resources, quiz/coding launch & AI revision plans |
| `/MilestoneAssessment`, `/milestone-assessment/:skillId` | `MilestoneAssessment` | `AppLayout` | 8-question skill milestone assessment (`>= 6/8` passes) or 5-question Quick Test (`>= 4/5` unlocks) |
| `/profile` | `Profile` | `AppLayout` | Displays signed-in learner profile from `localStorage` |
| `/github-connect` | `GitHubConnect` | `AppLayout` | GitHub OAuth connection or manual username linking (`localStorage`) |
| `/privacy-policy`, `/terms-of-service`, `/cookie-policy` | Legal pages | `AppLayout` | Static Privacy Policy, Terms of Service, and Cookie Policy pages |
| `*` | `Navigate` | — | Redirects unknown routes to `/` |

---

## Project Structure

```text
frontend/
├── vite.config.js                      # Proxies /api -> http://localhost:8080 (cookieDomainRewrite); Vitest jsdom config
├── package.json
└── src/
    ├── App.jsx                         # Route definitions & lazy loading
    ├── api/
    │   ├── config.js                   # API_BASE_URL (default "/api") & getBackendOrigin()
    │   └── auth.js                     # apiFetch wrapper: HttpOnly cookies, XSRF-TOKEN CSRF, auto-refresh & sessions
    ├── services/
    │   └── codingService.js            # Coding problems fetch helper
    ├── components/
    │   ├── Hooks/
    │   │   ├── useActiveSection.js     # Landing page scroll-spy hook
    │   │   └── useCodingProblems.js    # Coding problems hook placeholder
    │   ├── assessment/
    │   │   ├── Assessment.jsx
    │   │   └── MilestoneAssessment.jsx
    │   ├── auth/
    │   │   ├── Login.jsx
    │   │   ├── Signup.jsx
    │   │   └── OAuthCallback.jsx
    │   ├── coding/
    │   │   ├── CodingWorkspace.jsx
    │   │   ├── CodeEditor.jsx
    │   │   ├── ProblemPanel.jsx
    │   │   ├── SubmissionResult.jsx
    │   │   └── TestCases.jsx
    │   ├── dashboard/Dashboard.jsx
    │   ├── github/GitHubConnect.jsx
    │   ├── landing/
    │   │   ├── FeaturesSection.jsx
    │   │   ├── Footer.jsx
    │   │   ├── HowItWorksSection.jsx
    │   │   ├── Landing.jsx
    │   │   ├── Navbar.jsx
    │   │   └── OctoByteLogo.jsx
    │   ├── layout/
    │   │   ├── AppLayout.jsx
    │   │   └── Navbar.jsx
    │   ├── profile/profile.jsx
    │   ├── roadmap/
    │   │   ├── roadmap.jsx
    │   │   ├── roadmapUtils.js
    │   │   └── useRoadmapData.js
    │   └── skillgraph/
    │       ├── SkillCanvas.jsx
    │       ├── SkillGraph.jsx
    │       ├── graphUtils.js
    │       └── useSkillQuestions.js
    ├── pages/legal/
    │   ├── CookiePolicy.jsx
    │   ├── PrivacyPolicy.jsx
    │   └── TermsOfService.jsx
    └── test/
        ├── setup.js
        ├── Assessment.test.jsx
        ├── MilestoneAssessment.test.jsx
        ├── NavbarAndGitHubConnect.test.jsx
        ├── Roadmap.test.jsx
        ├── SkillGraph.test.jsx
        ├── apiConfig.test.js
        ├── authRefresh.test.js
        └── roadmapUtils.test.js
```

---

## Environment & Scripts

By default, `src/api/config.js` falls back to `"/api"`, which `vite.config.js` proxies to `http://localhost:8080` (`cookieDomainRewrite: "localhost"`). To point at a remote or tunnel backend, set `VITE_API_BASE_URL` in `frontend/.env`:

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
