# Rate Limiting Architecture & Design

## 1. Why Rate Limiting Is Required
The gateway exposes public authentication endpoints (`BCrypt(12)` password hashing, session creation) and authenticated endpoints that trigger expensive downstream work—GitHub Octokit API calls, Groq LLM generation/evaluation, Kafka events, and database writes. Without rate limiting, the platform is vulnerable to:
- Credential stuffing and brute-force login attempts (including rotating emails from a single IP).
- Account registration spam and email enumeration.
- CPU exhaustion via repeated `BCrypt(12)` hashing.
- Cost amplification and quota exhaustion on Groq LLM and GitHub APIs.

## 2. Why Fixed Window Counter
- **Simplicity & Predictability:** Uses a single integer counter per `(endpoint, hashed_identity)` key with a fixed TTL, making behavior easy to reason about, debug, and explain.
- **Minimal Overhead:** Requires one atomic Redis round-trip (`INCR` + `EXPIRE`) per protected request with negligible memory footprint compared to Sliding Window Logs or Token Bucket state structures.
- **Sufficient for Current Scope:** The goal is abuse prevention and cost control on specific high-risk routes rather than smooth traffic shaping.

## 3. Why Redis and `HandlerInterceptor`
- **Redis (`StringRedisTemplate` + Lua):** Redis is already deployed in the stack (`docker-compose.yml`) and wired into `gateway` (`spring-boot-starter-data-redis`). Storing counters in Redis keeps limits consistent across multiple gateway instances. A Lua script guarantees `INCR` and `EXPIRE` execute atomically so concurrent requests cannot race past the limit or leave keys without a TTL.
- **`HandlerInterceptor`:** Runs inside Spring MVC **after** `SecurityFilterChain` (including `CorsFilter` and `JwtAuthenticationFilter`) and **after** `RequestMappingHandlerMapping` resolves `BEST_MATCHING_PATTERN_ATTRIBUTE`. This gives direct access to:
  - Authenticated user identity (`SecurityContextHolder`),
  - Exact route templates (e.g., `/api/milestones/{attemptId}/submit`),
  - Automatic CORS headers on `429` / `503` responses.
  - OAuth2 authorization/callback routes (`/oauth2/**`, `/login/oauth2/**`) and static/polling `GET` routes remain unaffected.

## 4. Protected Endpoints & Limits

| Endpoint | Limit | Key | Reason |
|---|---|---|---|
| `POST /api/auth/login` | 5 / min | IP + normalized email | Prevent targeted credential stuffing & BCrypt CPU DoS without blocking unrelated users behind the same IP |
| `POST /api/auth/login` | 60 / min | Trusted IP | Prevent email-rotating brute-force attacks from a single IP while accommodating shared college NAT networks |
| `POST /api/auth/register` | 3 / hour | Trusted IP | Prevent automated account spam & email enumeration |
| `POST /api/auth/refresh` | 20 / min | Session ID (or IP) | Prevent refresh-token rotation DB churn |
| `POST /api/auth/oauth2/exchange` | 10 / min | Trusted IP | Prevent exchange-code brute forcing |
| `POST /api/github/verify/start` | 3 / 10 min | User | Protect GitHub Octokit API & Groq LLM question generation |
| `POST /api/github/verify/{sessionId}/submit` | 10 / 10 min | User | Protect Groq LLM answer evaluation |
| `POST /api/revision-roadmaps/milestone-failed` | 3 / 15 min | User | Protect Kafka + Groq LLM revision roadmap generation |
| `POST /api/milestones/{attemptId}/submit` | 5 / 10 min | User | Prevent repeated fail+submit loops that trigger AI revision roadmaps |
| `PATCH /api/milestones/{attemptId}/answers/{questionId}` | 60 / min | User | Cap rapid answer-saving writes while allowing normal quiz interaction |
| `POST /api/tracks/{trackSlug}/assessment/answers` | 60 / min | User | Cap automated assessment brute forcing while allowing normal IRT progression |

All limits are centralized in `RateLimitProperties` (`app.rate-limit.*`) and validated at startup (`@PostConstruct`) for positive limits/windows, valid HTTP methods, valid route patterns, non-null `KeyType`, and valid literal IPs in `trusted-proxies`.

## 5. Redis Keys, Hashing & Expiry
- **Key format:** `rl:<ruleKey>:<sha256_hex(identity)>`
- **Privacy & Consistency:** Every identity value (normalized email, authenticated user, IP, session ID) is SHA-256 hashed before constructing the Redis key. Raw email addresses or PII are never stored in Redis keys, and identical normalized identities always map to the same hash.
- **Atomic Lua execution:**
  1. `INCR` increments the key.
  2. If `current == 1`, `EXPIRE` sets the window TTL in seconds and returns `{current, windowSeconds}`.
  3. On subsequent hits, `TTL` is read and returned alongside `current` (if `ttl < 0`, `EXPIRE` is re-applied defensively).

## 6. HTTP 429 Response Behavior
When `current > limit`, `RateLimitInterceptor` short-circuits with:
- **Status:** `429 Too Many Requests`
- **Headers:** `Retry-After: <remaining_window_seconds>`, `X-RateLimit-Limit`, `X-RateLimit-Remaining: 0`, `Content-Type: application/json` (plus CORS headers from `CorsFilter`).
- **Body:** Standard `ApiErrorResponse` JSON (`timestamp`, `status`, `error`, `message`, `path`).

## 7. Trusted Reverse-Proxy Handling
- `X-Forwarded-For` is **ignored** unless `request.getRemoteAddr()` is explicitly listed as a literal IP in `app.rate-limit.trusted-proxies`.
- When `remoteAddr` is a trusted proxy, the interceptor walks `X-Forwarded-For` **from right to left**, skipping any configured trusted proxy IPs and selecting the first untrusted valid IP literal. This prevents attackers from spoofing their IP by prepending fake entries to `X-Forwarded-For` before the request reaches the reverse proxy.
- If `X-Forwarded-For` is missing or contains an invalid IP literal, the interceptor falls back to `remoteAddr`.

## 8. Limitations & Redis Failure Behavior
- **Fail-Closed Startup & Runtime:**
  - **Startup:** If `app.rate-limit.enabled=true` and `failClosed=true` (default) while `StringRedisTemplate` is unavailable, `RateLimitWebConfig` throws an `IllegalStateException` and fails startup rather than silently bypassing rate limiting. Setting `app.rate-limit.fail-closed=false` allows intentional fail-open startup with a warning log.
  - **Runtime:** If Redis becomes unreachable at runtime, `failClosed=true` rejects rate-limited requests with `503 Service Unavailable`, `Retry-After: 30`, and `ApiErrorResponse` JSON.
- **Fixed-Window Boundary Burst:** Up to `2 × limit` requests can occur across a window boundary reset.
- **Shared Redis `allkeys-lru` Eviction:** `docker-compose.yml` configures Redis with `256mb` and `allkeys-lru` shared with `CacheConfig`. Under memory pressure, Redis could evict `rl:*` keys early and reset counters; production deployments should isolate rate-limit Redis with `noeviction`.
