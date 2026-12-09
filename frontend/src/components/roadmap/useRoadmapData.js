import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../../api/config";
import { clearAuthSession, getAuthToken } from "../../api/auth";

const STORAGE_KEY = "roadmapCompletedTopics";

export function useRoadmapData(track) {
  const navigate = useNavigate();
  const storageKey = `${STORAGE_KEY}:${track}`;

  const [categories, setCategories] = useState([]);
  const [completed, setCompleted] = useState([]);
  const [skillStatuses, setSkillStatuses] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [resources, setResources] = useState({});
  const [resourceLoading, setResourceLoading] = useState(null);
  const [resourceError, setResourceError] = useState("");

  const getAuthHeaders = useCallback(() => {
    const token = getAuthToken();
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };
  }, []);

  useEffect(() => {
    async function loadRoadmap() {
      const token = getAuthToken();
      if (!token) {
        clearAuthSession();
        navigate("/login");
        return;
      }

      try {
        setLoading(true);
        setError("");

        const headers = {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        };
        const trackQuery = `track=${encodeURIComponent(track)}`;
        const [roadmapRes, progressRes] = await Promise.all([
          fetch(`${API_BASE_URL}/roadmap?${trackQuery}`, {
            method: "GET",
            headers,
          }),
          fetch(`${API_BASE_URL}/roadmap/progress?${trackQuery}`, {
            method: "GET",
            headers,
          }),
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
        const token = getAuthToken();
        if (!token) {
          clearAuthSession();
          navigate("/login");
          return;
        }

        const response = await fetch(
          `${API_BASE_URL}/roadmap/progress/${encodeURIComponent(topicKey)}?track=${encodeURIComponent(track)}`,
          {
            method: "PUT",
            headers: getAuthHeaders(),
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

        const token = getAuthToken();
        if (!token) {
          clearAuthSession();
          navigate("/login");
          return;
        }

        const response = await fetch(
          `${API_BASE_URL}/roadmap/topics/${encodeURIComponent(topicKey)}/resources?type=${type}&track=${encodeURIComponent(track)}`,
          {
            method: "GET",
            headers: getAuthHeaders(),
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

  return {
    categories,
    completed,
    skillStatuses,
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
