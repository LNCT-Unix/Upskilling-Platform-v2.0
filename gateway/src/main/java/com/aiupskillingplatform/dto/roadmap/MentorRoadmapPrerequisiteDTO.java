package com.aiupskillingplatform.dto.roadmap;

import java.io.Serializable;
import java.util.UUID;

public record MentorRoadmapPrerequisiteDTO(
        UUID skillId,
        String name,
        String slug
) implements Serializable {}
