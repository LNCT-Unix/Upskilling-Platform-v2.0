package com.aiupskillingplatform.dto.github;

/**
 * Flat JSON payload produced to {@code github.verification.requested}
 * for the Node.js github-verification-service.
 */
public record GitHubVerificationRequestEvent(
        String requestId,
        String userId,
        String repoUrl,
        String branch,
        String targetPath,
        String topicOrMilestone,
        String skillId,
        String skillSlug,
        String taskDescription
) {}
