package com.aiupskillingplatform.dto.github;

import java.util.List;

/**
 * Flat JSON payload produced to {@code github.verification.submission.requested}
 * for the Node.js github-verification-service.
 */
public record GitHubSubmissionRequestEvent(
        String submissionId,
        String sessionId,
        String userId,
        List<String> userAnswers
) {}
