package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.UUID;

public record TrackPublishResponse(
        UUID trackId,
        String slug,
        String status,
        boolean active,
        Instant validatedAt
) {}
