import { useCallback, useState } from "react";
import { fetchQuestionsBySkill } from "../../api/skillQuestions";

export default function useSkillQuestions() {
  const [result, setResult] = useState({ skillId: null, questions: [], loading: false, error: null });

  const fetchForSkill = useCallback(async (skill) => {
    const skillId = skill?.id || skill?.slug || null;
    if (!skill) return [];
    setResult({ skillId, questions: [], loading: true, error: null });
    try {
      const questions = (await fetchQuestionsBySkill(skill)) || [];
      if (questions.length !== 5) {
        throw new Error("Exactly five questions are required to start this quick test.");
      }
      setResult({ skillId, questions, loading: false, error: null });
      return questions;
    } catch (err) {
      const error = err?.message || "Failed to fetch questions for this skill. Please try again.";
      setResult({ skillId, questions: [], loading: false, error });
      throw err;
    }
  }, []);

  const retry = useCallback(async (skill) => {
    try {
      return await fetchForSkill(skill);
    } catch {
      return [];
    }
  }, [fetchForSkill]);

  const matchesSkill = (skill) => result.skillId === (skill?.id || skill?.slug || null);
  return {
    questions: result.questions,
    skillId: result.skillId,
    loading: result.loading,
    error: result.error,
    fetchForSkill,
    retry,
    reset: () => setResult({ skillId: null, questions: [], loading: false, error: null }),
    matchesSkill,
  };
}
