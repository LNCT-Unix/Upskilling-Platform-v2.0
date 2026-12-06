import { useCallback, useState } from "react";
import { API_BASE_URL } from "../../api/config";
import { getAuthToken } from "../../api/auth";

const QUESTION_COUNT = 5;
const EMPTY_RESULT = { skillId: null, loading: false, error: null };

// Asks the backend for a skill's questions and shapes each one for the assessment page.
async function fetchQuestionsBySkill(skill) {
  const token = getAuthToken();
  const response = await fetch(
    `${API_BASE_URL}/skills/${encodeURIComponent(skill.id)}/questions`,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      cache: "no-store",
    }
  );

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || data.error || `Failed to load questions (${response.status})`);
  }

  const list = Array.isArray(data) ? data : data.questions || [];
  if (list.length === 0) {
    throw new Error("No questions available for this skill.");
  }

  return data.slice(0, QUESTION_COUNT).map((q) => ({
    id: q.id,
    text: q.questionText,
    options: q.options,
    correctAnswer: q.correctAnswer,
    difficulty: q.difficulty,
  }));
}

// Fetches the quick test questions for a skill and tracks loading / error for the page.
export default function useSkillQuestions() {
  const [result, setResult] = useState(EMPTY_RESULT);

  const fetchForSkill = useCallback(async (skill) => {
    setResult({ ...EMPTY_RESULT, skillId: skill.id, loading: true });
    try {
      const questions = await fetchQuestionsBySkill(skill);
      if (questions.length !== QUESTION_COUNT) {
        throw new Error("Exactly five questions are required to start this quick test.");
      }
      setResult({ ...EMPTY_RESULT, skillId: skill.id });
      return questions;
    } catch (err) {
      const error = err?.message || "Failed to fetch questions for this skill. Please try again.";
      setResult({ ...EMPTY_RESULT, skillId: skill.id, error });
      throw err;
    }
  }, []);

  return { ...result, fetchForSkill };
}