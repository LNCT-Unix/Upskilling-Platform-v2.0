package com.aiupskillingplatform.dto.github;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;

/**
 * Kafka event published by github-verification-service to
 * {@code github.verification.questions.generated}.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record GitHubQuestionsGeneratedEvent(
        String requestId,
        String sessionId,
        String userId,
        String skillId,
        String skillSlug,
        String repositoryFullName,
        String branch,
        String commitSha,
        String targetPath,
        String topicOrMilestone,
        String status,
        Integer attemptsUsed,
        Integer maxAttempts,
        Integer attemptsRemaining,
        CodeVerification verification,
        List<Question> questions,
        String errorMessage
) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CodeVerification(
            Boolean passedCodeCheck,
            Double confidence,
            String summary,
            List<String> detectedConcepts
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Question(
            String id,
            String question,
            String type,
            List<String> options,
            String referencedFile
    ) {}
}
