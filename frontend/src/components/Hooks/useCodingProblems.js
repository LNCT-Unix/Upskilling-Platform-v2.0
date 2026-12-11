import { useState, useEffect } from "react";

function useCodingProblems() {
  const [problems, setProblems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // API se problems fetch karne ka logic
  // yahan baad mein add hoga

  return {
    problems,
    loading,
    error
  };
}

export default useCodingProblems;