package com.aiupskillingplatform.dto.mentor;

import java.util.UUID;

public record SkillResponse(
        UUID id,
        UUID trackId,
        UUID categoryId,
        String categoryName,
        String name,
        String slug,
        String description,
        String difficultyLevel,
        Integer sortOrder,
        boolean active
) {}
