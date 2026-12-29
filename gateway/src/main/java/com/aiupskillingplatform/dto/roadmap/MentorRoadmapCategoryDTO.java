package com.aiupskillingplatform.dto.roadmap;

import java.io.Serializable;
import java.util.List;
import java.util.UUID;

public record MentorRoadmapCategoryDTO(
        UUID categoryId,
        String categoryName,
        String categorySlug,
        Integer sortOrder,
        List<MentorRoadmapSkillDTO> skills
) implements Serializable {}
