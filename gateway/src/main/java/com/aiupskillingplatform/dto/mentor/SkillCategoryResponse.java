package com.aiupskillingplatform.dto.mentor;

import java.util.UUID;

public record SkillCategoryResponse(
        UUID id,
        String name,
        String slug
) {}
