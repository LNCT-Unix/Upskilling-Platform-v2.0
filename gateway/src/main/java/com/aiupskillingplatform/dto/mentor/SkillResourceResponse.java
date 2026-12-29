package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.UUID;

public record SkillResourceResponse(
        UUID id,
        UUID skillId,
        String type,
        String title,
        String url,
        String description,
        boolean approved,
        Instant createdAt,
        Instant updatedAt
) {}
