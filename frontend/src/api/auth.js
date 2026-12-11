// Centralized auth utility functions for user session management (HttpOnly cookie-based)
import { API_BASE_URL } from "./config";

const TOKEN_KEY = "token";
const USER_KEY = "user";

export function getAuthToken() {
  return null;
}

export function getCurrentUser() {
  const user = localStorage.getItem(USER_KEY);
  if (!user) return null;
  try {
    return JSON.parse(user);
  } catch {
    return null;
  }
}

export function setAuthSession(_token, user) {
  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }
}

export function clearAuthSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export async function logoutSession() {
  try {
    await fetch(`${API_BASE_URL}/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
  } catch {
    // Ignore network errors on logout; still clear local user state
  } finally {
    clearAuthSession();
  }
}

export function isAuthenticated() {
  return Boolean(getCurrentUser());
}

