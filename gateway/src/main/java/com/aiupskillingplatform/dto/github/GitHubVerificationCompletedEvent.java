package com.aiupskillingplatform.dto.github;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;

/**
 * Kafka event published by github-verification-service to
 * {@code github.verification.completed}. Supports both flat JSON payloads
 * (published via {@code publishRaw}) and wrapped envelope events ({@code payload}).
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record GitHubVerificationCompletedEvent(
        String eventId,
        String eventType,
        Integer version,
        String occurredAt,
        String correlationId,
        Payload payload,
        String requestId,
        String submissionId,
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
        Boolean passed,
        Integer attemptsUsed,
        Integer maxAttempts,
        Integer attemptsRemaining,
        String errorMessage,
        Evaluation evaluation
) {

    public Payload resolvePayload() {
        if (payload != null) {
            return payload;
        }
        return new Payload(
                sessionId,
                userId,
                skillId,
                skillSlug,
                repositoryFullName,
                branch,
                commitSha,
                targetPath,
                topicOrMilestone,
                status,
                evaluation
        );
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Payload(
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
            Evaluation evaluation
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Evaluation(
            Boolean passed,
            Double score,
            List<String> feedback
    ) {}
}
