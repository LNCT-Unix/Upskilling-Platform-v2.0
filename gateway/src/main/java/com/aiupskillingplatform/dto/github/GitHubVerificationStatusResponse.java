package com.aiupskillingplatform.dto.github;

import java.time.Instant;

public record GitHubVerificationStatusResponse(
        boolean success,
        String sessionId,
        String eventId,
        String status,
        boolean kafkaSynced,
        String repositoryFullName,
        String branch,
        String commitSha,
        String topicOrMilestone,
        String skillSlug,
        String skillStatus,
        GitHubVerificationCompletedEvent.Evaluation evaluation,
        Instant updatedAt
) {}
