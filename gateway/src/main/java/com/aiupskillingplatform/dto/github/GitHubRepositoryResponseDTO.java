package com.aiupskillingplatform.dto.github;

import java.time.Instant;
import java.util.UUID;

public record GitHubRepositoryResponseDTO(
        UUID id,
        UUID userId,
        UUID trackId,
        String trackSlug,
        String trackName,
        String repoUrl,
        String owner,
        String repoName,
        Instant createdAt,
        Instant updatedAt
) {}
