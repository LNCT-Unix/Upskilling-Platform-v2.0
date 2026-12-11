export async function verifyRepoAndGenerateQuestions({ files, topicOrMilestone, repositoryFullName }) {
  // Mahak verify user repo and generate 3 questions and store in mongodb
  // Must return: { verification, questions }
  throw new Error("generateVerificationQuestions not implemented yet");
}

export async function evaluateAnswers({ questions, userAnswers }) {
  // to verify the answers of the questions submitted by the user
  // Must return: { passed, score, feedback }
  // use a low paramiter  model here , kyuki bs verify krna he user ka inten 
  throw new Error("evaluateAnswers not implemented yet");
}