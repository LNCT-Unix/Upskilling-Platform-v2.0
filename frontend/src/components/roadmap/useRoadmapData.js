import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";
import { apiFetch, clearAuthSession, getAuthToken, isAuthenticated } from "../../api/auth";

const STORAGE_KEY = "roadmapCompletedTopics";
// Remembers which "do you want a revised roadmap?" prompts the learner closed
const DISMISSED_KEY = "revisionPromptDismissed";

function readDismissed() {
  try {
    const saved = JSON.parse(localStorage.getItem(DISMISSED_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

// Fetches the learner's AI revision roadmaps through the Spring Boot gateway.
// Returns an array (newest first), or null when the call failed, so callers
// can keep whatever they already have instead of wiping it on a hiccup.
async function fetchRevisionList(headers) {
  const response = await apiFetch(`${API_BASE_URL}/revision-roadmaps/me`, {
    method: "GET",
    headers,
    credentials: "include",
  });
  if (!response.ok) return null;

  const body = await response.json();
  const raw = Array.isArray(body?.data) ? body.data : body?.data ? [body.data] : [];
  const stamp = (revision) => new Date(revision.updatedAt || revision.createdAt || 0).getTime();
  return [...raw].sort((a, b) => stamp(b) - stamp(a));
}

export function useRoadmapData(track) {
  const navigate = useNavigate();
  const storageKey = `${STORAGE_KEY}:${track}`;

  const [categories, setCategories] = useState([]);
  const [completed, setCompleted] = useState([]);
  const [skillStatuses, setSkillStatuses] = useState({});
  // AI "revised roadmaps" created by the gateway when a milestone is failed
  const [revisions, setRevisions] = useState([]);
  const [dismissedRevisionIds, setDismissedRevisionIds] = useState(readDismissed);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [resources, setResources] = useState({});
  const [resourceLoading, setResourceLoading] = useState(null);
  const [resourceError, setResourceError] = useState("");

  const getAuthHeaders = useCallback(() => {
    return {
      "Content-Type": "application/json",
    };
  }, []);

  // Silent re-fetch of the revised roadmaps (never shows an error, never clears
  // the list when the call fails). Used when the learner comes back to the tab.
  const refreshRevisions = useCallback(async () => {
    if (!isAuthenticated()) return;
    try {
      const list = await fetchRevisionList(getAuthHeaders());
      if (list) setRevisions(list);
    } catch {
      /* revision service is optional - ignore */
    }
  }, [getAuthHeaders]);

  // Safety net for a failed milestone whose revised roadmap is missing.
  // The gateway normally creates the revised roadmap by itself when a quiz is failed, but it
  // only logs errors (e.g. the Node service was down or the AI call failed at that moment),
  // so nothing would ever appear. This asks the gateway to (re)generate it for the learner's
  // latest failed attempt of one skill. The gateway answers 404 when the skill was never
  // attempted and 400 when it was already passed - in both cases there is nothing to recover.
  const recoverRevision = useCallback(
      async (skillId) => {
        if (!skillId || !isAuthenticated()) return;
        try {
          const response = await apiFetch(`${API_BASE_URL}/revision-roadmaps/milestone-failed`, {
            method: "POST",
            headers: getAuthHeaders(),
            credentials: "include",
            body: JSON.stringify({ skillId }),
          });
          if (!response.ok) return;

          const body = await response.json();
          const created = body?.data;
          if (created && created._id) {
            setRevisions((previous) =>
                previous.some((revision) => revision._id === created._id)
                    ? previous
                    : [created, ...previous]
            );
            return;
          }

          if (body?.status === "QUEUED" && body?.requestId) {
            const requestId = encodeURIComponent(body.requestId);
            for (let attempt = 0; attempt < 30; attempt++) {
              await new Promise((resolve) => window.setTimeout(resolve, 2000));
              const statusRes = await apiFetch(
                  `${API_BASE_URL}/revision-roadmaps/status/${requestId}`,
                  {
                    method: "GET",
                    headers: getAuthHeaders(),
                    credentials: "include",
                  }
              );
              if (!statusRes.ok) break;
              const statusBody = await statusRes.json();
              if (statusBody?.status === "COMPLETED") {
                await refreshRevisions();
                break;
              }
              if (statusBody?.status === "FAILED") {
                break;
              }
            }
          }
        } catch {
          /* revision service is optional - ignore */
        }
      },
      [getAuthHeaders, refreshRevisions]
  );

  useEffect(() => {
    async function loadRoadmap() {
      try {
        setLoading(true);
        setError("");

        const headers = {
          "Content-Type": "application/json",
        };
        const trackQuery = `track=${encodeURIComponent(track)}`;
        const [roadmapRes, progressRes, revisionList] = await Promise.all([
          apiFetch(`${API_BASE_URL}/roadmap?${trackQuery}`, {
            method: "GET",
            credentials: "include",
            headers,
          }),
          apiFetch(`${API_BASE_URL}/roadmap/progress?${trackQuery}`, {
            method: "GET",
            credentials: "include",
            headers,
          }),
          // Optional: if the revision service is down the roadmap must still load
          fetchRevisionList(headers).catch(() => null),
        ]);

        if (roadmapRes.status === 401 || progressRes.status === 401) {
          clearAuthSession();
          navigate("/login");
          return;
        }

        if (!roadmapRes.ok) {
          throw new Error(`Roadmap API error: ${roadmapRes.status}`);
        }

        const roadmapData = await roadmapRes.json();
        setCategories(roadmapData.categories || []);
        setRevisions(revisionList || []);

        if (progressRes.ok) {
          const progressData = await progressRes.json();
          const completedTopics = Array.isArray(progressData.completed)
              ? progressData.completed
              : [];
          setCompleted(completedTopics);
          setSkillStatuses(
              progressData.skillStatuses && typeof progressData.skillStatuses === "object"
                  ? progressData.skillStatuses
                  : {}
          );
          localStorage.setItem(storageKey, JSON.stringify(completedTopics));
        } else {
          try {
            const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
            setCompleted(Array.isArray(saved) ? saved : []);
          } catch {
            setCompleted([]);
          }
        }
      } catch (loadError) {
        console.error("Roadmap loading error:", loadError);
        setError("Could not load roadmap. Please check backend connection.");
      } finally {
        setLoading(false);
      }
    }

    loadRoadmap();
  }, [navigate, storageKey, track]);

  // The backend creates the revision after the assessment submission.
  // Poll while this roadmap page is mounted so an asynchronously-created
  // revision appears without requiring a full page reload.
  useEffect(() => {
    refreshRevisions();

    const pollId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        refreshRevisions();
      }
    }, 5000);

    const onVisible = () => {
      if (document.visibilityState === "visible") refreshRevisions();
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      window.clearInterval(pollId);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [refreshRevisions]);

  // "Not now" on the revised-roadmap prompt - remembered per revision
  const dismissRevisionPrompt = useCallback((revisionId) => {
    setDismissedRevisionIds((previous) => {
      if (previous.includes(revisionId)) return previous;
      const next = [...previous, revisionId];
      try {
        localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable - dismissal just lasts for this session */
      }
      return next;
    });
  }, []);

  const toggleTopic = useCallback(
      async (topicKey) => {
        const isCurrentlyDone = completed.includes(topicKey);
        const newDone = !isCurrentlyDone;
        const optimisticCompleted = newDone
            ? [...completed, topicKey]
            : completed.filter((key) => key !== topicKey);

        setCompleted(optimisticCompleted);
        localStorage.setItem(storageKey, JSON.stringify(optimisticCompleted));

        try {
          const response = await apiFetch(
              `${API_BASE_URL}/roadmap/progress/${encodeURIComponent(topicKey)}?track=${encodeURIComponent(track)}`,
              {
                method: "PUT",
                headers: getAuthHeaders(),
                credentials: "include",
                body: JSON.stringify({ done: newDone }),
              }
          );

          if (response.status === 401) {
            clearAuthSession();
            navigate("/login");
            return;
          }

          if (!response.ok) {
            throw new Error(`Progress API error: ${response.status}`);
          }

          const data = await response.json();
          if (data && Array.isArray(data.completed)) {
            setCompleted(data.completed);
            localStorage.setItem(storageKey, JSON.stringify(data.completed));
          }
          if (data && data.skillStatuses && typeof data.skillStatuses === "object") {
            setSkillStatuses(data.skillStatuses);
          }
        } catch (saveError) {
          console.error("Failed to update progress on backend:", saveError);
          setCompleted(completed);
          localStorage.setItem(storageKey, JSON.stringify(completed));
        }
      },
      [completed, getAuthHeaders, navigate, storageKey, track]
  );

  const loadResources = useCallback(
      async (topicKey, type) => {
        const cacheKey = `${topicKey}-${type}`;
        if (resources[cacheKey]) return;

        try {
          setResourceLoading(cacheKey);
          setResourceError("");

          const response = await apiFetch(
              `${API_BASE_URL}/roadmap/topics/${encodeURIComponent(topicKey)}/resources?type=${type}&track=${encodeURIComponent(track)}`,
              {
                method: "GET",
                headers: getAuthHeaders(),
                credentials: "include",
              }
          );

          if (response.status === 401) {
            clearAuthSession();
            navigate("/login");
            return;
          }

          if (!response.ok) {
            throw new Error(`Resource API error: ${response.status}`);
          }

          const data = await response.json();
          setResources((previous) => ({
            ...previous,
            [cacheKey]: Array.isArray(data) ? data : [],
          }));
        } catch (loadError) {
          console.error("Resource loading error:", loadError);
          setResourceError("Could not load resources.");
        } finally {
          setResourceLoading(null);
        }
      },
      [getAuthHeaders, navigate, resources, track]
  );

  // Tick / untick one item of a revised roadmap checklist.
  // Updates the screen immediately, then saves through the gateway.
  const toggleRevisionItem = useCallback(
      async (adaptationId, itemId, completedValue) => {
        const applyLocally = (value) =>
            setRevisions((previous) =>
                previous.map((revision) =>
                    revision._id === adaptationId
                        ? {
                          ...revision,
                          checklist: (revision.checklist || []).map((item) =>
                              item.itemId === itemId ? { ...item, completed: value } : item
                          ),
                        }
                        : revision
                )
            );

        applyLocally(completedValue);

        try {
          const response = await apiFetch(
              `${API_BASE_URL}/revision-roadmaps/${encodeURIComponent(adaptationId)}/checklist`,
              {
                method: "PATCH",
                headers: getAuthHeaders(),
                credentials: "include",
                body: JSON.stringify({ itemId, completed: completedValue }),
              }
          );

          if (response.status === 401) {
            clearAuthSession();
            navigate("/login");
            return;
          }

          if (!response.ok) {
            throw new Error(`Revision checklist API error: ${response.status}`);
          }

          const body = await response.json();
          if (body && body.data && body.data._id) {
            setRevisions((previous) =>
                previous.map((revision) =>
                    revision._id === body.data._id ? { ...revision, ...body.data } : revision
                )
            );
          }
        } catch (saveError) {
          console.error("Failed to update revision checklist:", saveError);
          applyLocally(!completedValue);
        }
      },
      [getAuthHeaders, navigate]
  );

  return {
    categories,
    completed,
    dismissedRevisionIds,
    dismissRevisionPrompt,
    recoverRevision,
    refreshRevisions,
    revisions,
    skillStatuses,
    toggleRevisionItem,
    error,
    loadResources,
    loading,
    resourceError,
    resourceLoading,
    resources,
    setResourceError,
    toggleTopic,
  };
}

