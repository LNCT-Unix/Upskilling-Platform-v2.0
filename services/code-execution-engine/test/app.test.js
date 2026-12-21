import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { extractJavaClassName } from "../src/services/java.executor.js";
import { executeRequestSchema } from "../src/types/execution.schema.js";

describe("extractJavaClassName", () => {
  it("extracts public class name", () => {
    const code = `
      import java.util.*;
      public class Solution {
        public static void main(String[] args) {}
      }
    `;
    assert.equal(extractJavaClassName(code), "Solution");
  });

  it("ignores public class mentioned inside comments", () => {
    const code = `
      // public class FakeClass {}
      /* public class AnotherFake {} */
      public class Main {
        public static void main(String[] args) {}
      }
    `;
    assert.equal(extractJavaClassName(code), "Main");
  });

  it("falls back to Main when no public class is declared", () => {
    const code = `
      class Helper {
        public static void main(String[] args) {}
      }
    `;
    assert.equal(extractJavaClassName(code), "Main");
  });
});

describe("executeRequestSchema", () => {
  it("defaults language to java and stdin to empty string", () => {
    const parsed = executeRequestSchema.safeParse({
      sourceCode: "public class Main {}"
    });
    assert.equal(parsed.success, true);
    assert.equal(parsed.data.language, "java");
    assert.equal(parsed.data.stdin, "");
  });

  it("rejects empty sourceCode and unsupported language", () => {
    const emptyRes = executeRequestSchema.safeParse({ sourceCode: "" });
    assert.equal(emptyRes.success, false);

    const langRes = executeRequestSchema.safeParse({
      language: "python",
      sourceCode: "print(1)"
    });
    assert.equal(langRes.success, false);
  });
});

describe("code-execution-engine HTTP API", () => {
  let server;
  let baseUrl;
  const originalKey = process.env.INTERNAL_API_KEY;
  let dockerHealthy = true;

  before(async () => {
    process.env.INTERNAL_API_KEY = "test-internal-secret";
    const app = createApp({
      checkDocker: async () => {
        if (!dockerHealthy) {
          throw new Error("Docker pipe unavailable");
        }
        return true;
      },
      executors: {
        java: async (sourceCode, stdin) => ({
          status: "SUCCESS",
          phase: "EXECUTE",
          stdout: `ran:${extractJavaClassName(sourceCode)}|stdin:${stdin}`,
          stderr: "",
          exitCode: 0,
          executionTimeMs: 12,
          outputTruncated: false
        })
      }
    });

    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (originalKey === undefined) {
      delete process.env.INTERNAL_API_KEY;
    } else {
      process.env.INTERNAL_API_KEY = originalKey;
    }
    await new Promise((resolve) => server.close(resolve));
  });

  it("returns 200 on GET /", async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { status: "ok", service: "code-execution-engine" });
  });

  it("returns 200 on GET /health when Docker is connected and 503 when disconnected", async () => {
    dockerHealthy = true;
    const okRes = await fetch(`${baseUrl}/health`);
    assert.equal(okRes.status, 200);

    dockerHealthy = false;
    const errRes = await fetch(`${baseUrl}/health`);
    assert.equal(errRes.status, 503);
    dockerHealthy = true;
  });

  it("rejects POST /api/execute without valid x-internal-secret", async () => {
    const res = await fetch(`${baseUrl}/api/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language: "java", sourceCode: "public class Main {}" })
    });
    assert.equal(res.status, 401);
  });

  it("returns 400 on invalid request payload", async () => {
    const res = await fetch(`${baseUrl}/api/execute`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": "test-internal-secret"
      },
      body: JSON.stringify({ language: "java", sourceCode: "" })
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
  });

  it("returns 400 on malformed JSON body", async () => {
    const res = await fetch(`${baseUrl}/api/execute`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": "test-internal-secret"
      },
      body: "{bad json"
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
  });

  it("executes Java request when authorized and valid", async () => {
    const res = await fetch(`${baseUrl}/api/execute`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": "test-internal-secret"
      },
      body: JSON.stringify({
        language: "java",
        sourceCode: "public class Solution { public static void main(String[] args) {} }",
        stdin: "10\n20\n"
      })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.status, "SUCCESS");
    assert.equal(body.stdout, "ran:Solution|stdin:10\n20\n");
  });
});
