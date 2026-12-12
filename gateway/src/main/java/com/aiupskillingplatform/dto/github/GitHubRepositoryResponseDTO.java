package com.aiupskillingplatform.dto.github;

import java.time.Instant;
import java.util.UUID;

public record GitHubRepositoryResponseDTO(
        UUID id,
        UUID githubAccountId,
        String githubUsername,
        String repoUrl,
        String owner,
        String repoName,
        Instant createdAt,
        Instant updatedAt
) {}
