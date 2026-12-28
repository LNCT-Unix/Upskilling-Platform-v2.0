package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.UUID;

public record MentorProfileResponse(
        UUID id,
        UUID userId,
        String mentorKey,
        boolean active,
        Instant createdAt,
        Instant updatedAt
) {}
