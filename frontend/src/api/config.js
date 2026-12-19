// Centralized API configuration
// Reads from Vite environment variable or defaults to local Vite proxy/backend
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() || "/api";

export function getBackendOrigin() {
  if (/^https?:\/\//i.test(API_BASE_URL)) {
    return new URL(API_BASE_URL).origin;
  }

  return `${window.location.protocol}//${window.location.hostname}:8080`;
}
