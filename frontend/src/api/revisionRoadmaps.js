import { API_BASE_URL } from "./config";
import { getAuthToken, clearAuthSession } from "./auth";

const SKILL_SLUG_OVERRIDES = {
  "transactions-acid": "transactions-acid-properties",
  "docker-ci-cd": "docker-cicd",
};

/**
 * Convert a step or skill title into the backend skillSlug format.
 */
export function toSkillSlug(title) {
  const slug = (title || "")
    .toLowerCase()
    .replace(/\b(and|the)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return SKILL_SLUG_OVERRIDES[slug] || slug;
}

function normalizeText(value) {
  return (value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Find an active revision adaptation matching a static roadmap step.
 */
export function matchAdaptationToStep(adaptations, step) {
  if (!Array.isArray(adaptations) || adaptations.length === 0 || !step) {
    return null;
  }

  const stepTitle = Array.isArray(step) ? step[1] : step.title;
  const stepSlug =
    (!Array.isArray(step) && (step.skillSlug || step.slug)) ||
    toSkillSlug(stepTitle);
  const stepSkillId = !Array.isArray(step) ? step.skillId : null;
  const normalizedTitle = normalizeText(stepTitle);

  return (
    adaptations.find((adaptation) => {
      if (!adaptation) return false;
      if (stepSkillId && adaptation.skillId === String(stepSkillId)) {
        return true;
      }
      if (
        adaptation.skillSlug &&
        stepSlug &&
        adaptation.skillSlug.toLowerCase() === stepSlug.toLowerCase()
      ) {
        return true;
      }
      const normalizedSkillName = normalizeText(adaptation.skillName);
      if (normalizedTitle && normalizedSkillName) {
        return (
          normalizedSkillName === normalizedTitle ||
          normalizedSkillName.startsWith(normalizedTitle) ||
          normalizedTitle.startsWith(normalizedSkillName)
        );
      }
      return false;
    }) || null
  );
}

async function authorizedFetch(path, options = {}) {
  const token = getAuthToken();
  if (!token) {
    const err = new Error("Not authenticated");
    err.status = 401;
    throw err;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  if (res.status === 401) {
    clearAuthSession();
    const err = new Error("Session expired");
    err.status = 401;
    throw err;
  }

  return res;
}

/**
 * Fetch the logged-in learner's active milestone-failure revision roadmaps.
 * Returns null when filtering by skillSlug/skillId and none exists (404),
 * or an array when fetching all active plans.
 */
export async function getMyRevisionRoadmaps(params = {}) {
  const search = new URLSearchParams();
  if (params.skillSlug) search.set("skillSlug", params.skillSlug);
  if (params.skillId) search.set("skillId", params.skillId);
  if (params.includeArchived) search.set("includeArchived", "true");

  const qs = search.toString() ? `?${search.toString()}` : "";
  const res = await authorizedFetch(`/revision-roadmaps/me${qs}`, {
    method: "GET",
  });

  if (res.status === 404) {
    return params.skillSlug || params.skillId ? null : [];
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      body.message || `Failed to load revision roadmap (${res.status})`
    );
  }

  return body?.data ?? (params.skillSlug || params.skillId ? null : []);
}

/**
 * Explicitly generate (or idempotently retrieve) a dynamic revision roadmap
 * for a failed milestone attempt.
 */
export async function generateRevisionRoadmap(payload) {
  const res = await authorizedFetch("/revision-roadmaps/milestone-failed", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      body.message || `Failed to generate revision roadmap (${res.status})`
    );
  }

  return body?.data ?? null;
}

/**
 * Toggle completion of a remediation checklist item and receive the updated plan.
 */
export async function updateRevisionChecklistItem(
  adaptationId,
  itemId,
  completed
) {
  const res = await authorizedFetch(
    `/revision-roadmaps/${encodeURIComponent(adaptationId)}/checklist`,
    {
      method: "PATCH",
      body: JSON.stringify({ itemId, completed }),
    }
  );

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      body.message || `Failed to update checklist item (${res.status})`
    );
  }

  return body?.data ?? null;
}
