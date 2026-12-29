import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { apiFetch, setAuthSession, getCurrentUser } from "../api/auth";

describe("apiFetch automatic refresh and concurrency deduplication", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    document.cookie = "XSRF-TOKEN=test-csrf-token; path=/";
    setAuthSession(null, { id: "u1", email: "dev@example.com" });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("refreshes once when multiple concurrent requests receive 401 and retries both", async () => {
    let protectedAttempts = 0;
    let refreshCalls = 0;

    global.fetch = vi.fn(async (url, init) => {
      if (String(url).includes("/auth/refresh")) {
        refreshCalls += 1;
        expect(init.headers.get("X-XSRF-TOKEN")).toBe("test-csrf-token");
        return new Response(JSON.stringify({ id: "u1", email: "dev@example.com" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      protectedAttempts += 1;
      if (protectedAttempts <= 2) {
        return new Response(null, { status: 401 });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const [r1, r2] = await Promise.all([
      apiFetch("/api/protected-1"),
      apiFetch("/api/protected-2"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
  });

  it("clears auth state when refresh fails", async () => {
    global.fetch = vi.fn(async (url) => {
      if (String(url).includes("/auth/refresh")) {
        return new Response(null, { status: 401 });
      }
      return new Response(null, { status: 401 });
    });

    const res = await apiFetch("/api/protected-1");
    expect(res.status).toBe(401);
    expect(getCurrentUser()).toBeNull();
  });

  it("does not attempt refresh on public auth and OTP endpoints", async () => {
    const publicPaths = [
      "/api/auth/login",
      "/api/auth/mentor/login",
      "/api/auth/register",
      "/api/auth/mentor/register",
      "/api/auth/verify-email",
      "/api/auth/resend-verification",
      "/api/auth/password/forgot",
      "/api/auth/password/reset",
    ];

    for (const path of publicPaths) {
      let refreshCalls = 0;
      global.fetch = vi.fn(async (url) => {
        if (String(url).includes("/auth/refresh")) {
          refreshCalls += 1;
        }
        return new Response(null, { status: 401 });
      });

      const res = await apiFetch(path, { method: "POST" });
      expect(res.status).toBe(401);
      expect(refreshCalls).toBe(0);
    }
  });

  it("retries original request without clearing auth when refresh returns 409 concurrent conflict", async () => {
    let attempts = 0;
    global.fetch = vi.fn(async (url) => {
      if (String(url).includes("/auth/refresh")) {
        return new Response(null, { status: 409 });
      }
      attempts += 1;
      if (attempts === 1) {
        return new Response(null, { status: 401 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const res = await apiFetch("/api/protected-1");
    expect(res.status).toBe(200);
    expect(getCurrentUser()).not.toBeNull();
  });
});
