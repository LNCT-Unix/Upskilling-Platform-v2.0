package com.aiupskillingplatform.dto.github;

import java.time.Instant;
import java.util.List;

public record GitHubVerificationStatusResponse(
        boolean success,
        String requestId,
        String sessionId,
        String eventId,
        String status,
        boolean kafkaSynced,
        String repositoryFullName,
        String branch,
        String commitSha,
        String targetPath,
        String topicOrMilestone,
        String skillSlug,
        String skillStatus,
        Integer attemptsUsed,
        Integer maxAttempts,
        Integer attemptsRemaining,
        GitHubQuestionsGeneratedEvent.CodeVerification verification,
        List<GitHubQuestionsGeneratedEvent.Question> questions,
        GitHubVerificationCompletedEvent.Evaluation evaluation,
        String errorMessage,
        Instant updatedAt
) {}
