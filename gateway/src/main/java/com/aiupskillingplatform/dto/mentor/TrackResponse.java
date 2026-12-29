package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.UUID;

public record TrackResponse(
        UUID id,
        String name,
        String slug,
        String description,
        boolean active,
        UUID mentorId,
        String status,
        boolean validated,
        Instant lastValidatedAt
) {}
