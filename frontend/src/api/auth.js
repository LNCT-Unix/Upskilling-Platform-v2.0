// Centralized auth & API fetch utilities (HttpOnly cookie-based with CSRF + auto-refresh)
import { API_BASE_URL } from "./config";

const TOKEN_KEY = "token";
const USER_KEY = "user";
const LEGACY_MENTOR_USER_KEY = "mentor_user";
const LEGACY_MENTOR_KEY = "mentor_unique_key";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS", "TRACE"]);
const NO_REFRESH_PATHS = [
  "/auth/login",
  "/auth/mentor/login",
  "/auth/register",
  "/auth/mentor/register",
  "/auth/verify-email",
  "/auth/resend-verification",
  "/auth/password/forgot",
  "/auth/password/reset",
  "/auth/refresh",
  "/auth/logout",
  "/auth/oauth2/exchange",
];

let inFlightRefreshPromise = null;

export function getAuthToken() {
  return null;
}

export function normalizeUser(user) {
  if (!user || typeof user !== "object" || Array.isArray(user)) {
    return null;
  }

  let rawRoles = [];
  if (Array.isArray(user.roles)) {
    rawRoles = user.roles;
  } else if (typeof user.role === "string" && user.role.trim() !== "") {
    rawRoles = [user.role];
  }

  const roles = Array.from(
    new Set(
      rawRoles
        .filter((r) => typeof r === "string" && r.trim() !== "")
        .map((r) => r.trim().toUpperCase())
    )
  );

  const normalized = {
    ...user,
    roles,
  };

  if (typeof user.activeRole === "string" && user.activeRole.trim() !== "") {
    normalized.activeRole = user.activeRole.trim().toUpperCase();
  }

  return normalized;
}

export function hasRole(user, role) {
  if (!user || typeof role !== "string" || role.trim() === "") {
    return false;
  }
  const normalized = normalizeUser(user);
  return normalized ? normalized.roles.includes(role.trim().toUpperCase()) : false;
}

export function hasLearnerAccess(user) {
  return hasRole(user, "USER") || hasRole(user, "MENTOR");
}

export function canSwitchRoles(user) {
  return hasRole(user, "MENTOR");
}

export function getActiveRole(user) {
  const normalized = normalizeUser(user);
  if (!normalized) return null;
  if (
    normalized.activeRole &&
    (normalized.roles.includes(normalized.activeRole) ||
      (normalized.activeRole === "USER" && hasLearnerAccess(normalized)))
  ) {
    return normalized.activeRole;
  }
  if (hasRole(normalized, "MENTOR") && !hasRole(normalized, "USER")) {
    return "MENTOR";
  }
  if (hasRole(normalized, "USER")) {
    return "USER";
  }
  return normalized.roles[0] || null;
}

export function setActiveRole(role) {
  const current = getCurrentUser();
  if (!current || typeof role !== "string" || role.trim() === "") {
    return current;
  }
  const nextRole = role.trim().toUpperCase();
  const updated = { ...current, activeRole: nextRole };
  localStorage.setItem(USER_KEY, JSON.stringify(updated));
  return updated;
}

export function getCurrentUser() {
  const user = localStorage.getItem(USER_KEY);
  if (!user) return null;
  try {
    return normalizeUser(JSON.parse(user));
  } catch {
    return null;
  }
}

export function setAuthSession(_token, user) {
  if (user) {
    const normalized = normalizeUser(user);
    if (normalized) {
      if (!normalized.activeRole) {
        const existing = getCurrentUser();
        if (
          existing?.activeRole &&
          (normalized.roles.includes(existing.activeRole) ||
            (existing.activeRole === "USER" && hasLearnerAccess(normalized)))
        ) {
          normalized.activeRole = existing.activeRole;
        }
      }
      localStorage.setItem(USER_KEY, JSON.stringify(normalized));
    }
  }
}

export function clearAuthSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(LEGACY_MENTOR_USER_KEY);
  localStorage.removeItem(LEGACY_MENTOR_KEY);
  localStorage.removeItem("github_connection");
}

export function getCsrfToken() {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith("XSRF-TOKEN="));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : null;
}

export async function ensureCsrfToken() {
  const existing = getCsrfToken();
  if (existing) return existing;

  try {
    await fetch(`${API_BASE_URL}/auth/csrf`, {
      method: "GET",
      credentials: "include",
    });
  } catch {
    // Let the caller proceed; backend will enforce CSRF if required
  }
  return getCsrfToken();
}

function shouldSkipRefresh(input) {
  const url = typeof input === "string" ? input : input?.url || "";
  return NO_REFRESH_PATHS.some((path) => url.includes(path));
}

async function buildRequestInit(init = {}) {
  const method = (init.method || "GET").toUpperCase();
  const headers = new Headers(init.headers || {});

  if (!SAFE_METHODS.has(method)) {
    const csrfToken = await ensureCsrfToken();
    if (csrfToken && !headers.has("X-XSRF-TOKEN")) {
      headers.set("X-XSRF-TOKEN", csrfToken);
    }
  }

  return {
    ...init,
    method,
    headers,
    credentials: "include",
  };
}

export async function refreshSession() {
  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  inFlightRefreshPromise = (async () => {
    try {
      const requestInit = await buildRequestInit({ method: "POST" });
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, requestInit);
      if (res.ok) {
        const user = await res.json().catch(() => null);
        if (user && user.id) {
          setAuthSession(null, user);
        }
        return true;
      }
      if (res.status === 409) {
        // Another concurrent request/tab just rotated the refresh token and updated cookies.
        await new Promise((resolve) => setTimeout(resolve, 100));
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      inFlightRefreshPromise = null;
    }
  })();

  return inFlightRefreshPromise;
}

export async function apiFetch(input, init = {}) {
  const requestInit = await buildRequestInit(init);
  const response = await fetch(input, requestInit);

  if (response.status !== 401 || shouldSkipRefresh(input)) {
    return response;
  }

  const refreshed = await refreshSession();
  if (!refreshed) {
    clearAuthSession();
    if (
      typeof window !== "undefined" &&
      window.location.pathname !== "/login"
    ) {
      window.location.assign("/login");
    }
    return response;
  }

  const retryInit = await buildRequestInit(init);
  return fetch(input, retryInit);
}

export async function logoutSession() {
  try {
    const requestInit = await buildRequestInit({ method: "POST" });
    await fetch(`${API_BASE_URL}/auth/logout`, requestInit);
  } catch {
    // Ignore network errors on logout; still clear local user state
  } finally {
    clearAuthSession();
  }
}

export async function logoutAllSessions() {
  try {
    const requestInit = await buildRequestInit({ method: "POST" });
    await fetch(`${API_BASE_URL}/auth/logout-all`, requestInit);
  } finally {
    clearAuthSession();
  }
}

export async function getActiveSessions() {
  const res = await apiFetch(`${API_BASE_URL}/auth/sessions`);
  if (!res.ok) {
    throw new Error("Unable to load active sessions");
  }
  return res.json();
}

export async function revokeSession(sessionId) {
  const res = await apiFetch(
    `${API_BASE_URL}/auth/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" }
  );
  if (!res.ok) {
    throw new Error("Unable to revoke session");
  }
}

export function isAuthenticated() {
  return Boolean(getCurrentUser());
}

