package com.aiupskillingplatform.dto.github;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;

/**
 * Kafka envelope event published by github-verification-service to
 * {@code github.verification.completed}.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record GitHubVerificationCompletedEvent(
        String eventId,
        String eventType,
        Integer version,
        String occurredAt,
        String correlationId,
        Payload payload
) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Payload(
            String sessionId,
            String userId,
            String repositoryFullName,
            String branch,
            String commitSha,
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
