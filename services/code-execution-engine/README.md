# Code Execution Engine (`services/code-execution-engine`)

Scaffolded TypeScript service for isolated Java 21 code compilation and execution inside ephemeral Docker containers (`dockerode` + `eclipse-temurin:21-jdk`).

> **Current Status:** Only the core Docker Java executor (`src/services/java.executor.ts`) and two standalone smoke-test scripts (`docker-test.ts`, `test-java.ts`) are implemented. An Express HTTP server, route handlers, build scripts, and `gateway/` integration (`POST /api/code-verification/verify`, currently returning `501 Not Implemented`) are not yet wired up.

---

## Tech Stack

- **Language & Runtime:** TypeScript 7 (`"type": "module"`, `"module": "nodenext"`), executed via `tsx`
- **Container Sandbox:** `dockerode` (`^5.0.1`) targeting `eclipse-temurin:21-jdk`
- **Planned / Installed Libraries:** `express` (`^5.3.0`), `tar-stream` (`^3.3.0`), `zod` (`^4.6.7`)

---

## Project Structure

```text
code-execution-engine/
├── src/
│   └── services/
│       └── java.executor.ts    # executeJava(sourceCode, stdin): hardened Docker Java 21 runner
├── docker-test.ts              # Smoke script checking Docker engine connectivity
├── test-java.ts                # Smoke script executing a base64-encoded Java Scanner sample
├── package.json
└── tsconfig.json
```

---

## Sandbox Hardening (`java.executor.ts`)

`executeJava(sourceCode, stdin = "")` expects base64-encoded Java source (`Main.java`) and optional base64-encoded `stdin`, runs inside a container with:
- `User: "1000:1000"`, `NetworkMode: "none"`, `ReadonlyRootfs: true`
- `Memory: 256MB`, `NanoCpus: 1_000_000_000` (1 CPU), `PidsLimit: 64`
- `CapDrop: ["ALL"]`, `SecurityOpt: ["no-new-privileges:true"]`
- Writable `/tmp` tmpfs (`64m`, `nosuid,nodev`)
- Timeouts: `10s` for `javac Main.java`, `3s` for `java -cp /tmp Main` (`64 KiB` stdout/stderr cap per stream)
- Guaranteed container cleanup in `finally` (`container.remove({ force: true })`)

Docker socket resolution defaults to `process.env.DOCKER_SOCKET`, falling back to `//./pipe/docker_engine` on Windows (`win32`) or `/var/run/docker.sock` on Unix.

---

## Running Smoke Scripts Locally

Requires a running Docker daemon and the `eclipse-temurin:21-jdk` image:

```bash
cd services/code-execution-engine
npm install

# Check Docker engine connectivity (Windows named pipe in docker-test.ts)
npx tsx docker-test.ts

# Run sample Java execution test
npx tsx test-java.ts
```

> Note: `npm test` currently exits with `"Error: no test specified"` because no automated test suite has been added yet.
