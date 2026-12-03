import { useCallback, useEffect, useState } from "react";
import { fetchQuestionsBySkill } from "../../api/skillQuestions";

export default function useSkillQuestions(skill) {
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const retry = useCallback(async () => {
    if (!skill) return;
    setLoading(true);
    setError(null);
    try {
      setQuestions((await fetchQuestionsBySkill(skill)) || []);
    } catch (err) {
      console.error("Error fetching skill questions:", err);
      setError(err?.message || "Failed to fetch questions for this skill. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [skill?.id]);

  useEffect(() => {
    let cancelled = false;
    if (!skill) {
      setQuestions([]);
      setLoading(false);
      setError(null);
      return undefined;
    }

    setLoading(true);
    setError(null);
    fetchQuestionsBySkill(skill)
      .then((result) => {
        if (!cancelled) setQuestions(result || []);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Error fetching skill questions:", err);
        setError(err?.message || "Failed to fetch questions for this skill. Please try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [skill?.id]);

  return { questions, loading, error, retry };
}
