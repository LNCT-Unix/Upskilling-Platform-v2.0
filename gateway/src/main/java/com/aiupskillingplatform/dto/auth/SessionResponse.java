package com.aiupskillingplatform.dto.auth;

import java.time.Instant;
import java.util.UUID;

public record SessionResponse(
        UUID id,
        String userAgent,
        String ipAddress,
        Instant createdAt,
        Instant lastAccessedAt,
        Instant expiresAt,
        boolean current
) {}
