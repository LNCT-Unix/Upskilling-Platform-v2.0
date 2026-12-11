const API_URL = import.meta.env.VITE_API_BASE_URL;

export async function getCodingProblems() {
  const response = await fetch(
    `${API_URL}/coding/problems`,
    {
      credentials: "include",
    }
  );

  if (!response.ok) {
    throw new Error("Unable to fetch problems");
  }

  return response.json();
}