package com.aiupskillingplatform.dto.roadmap;

import java.io.Serializable;
import java.util.List;
import java.util.UUID;

public record MentorRoadmapSkillDTO(
        UUID skillId,
        String name,
        String slug,
        String description,
        String difficultyLevel,
        Integer sortOrder,
        List<MentorRoadmapPrerequisiteDTO> prerequisites,
        List<TopicResourceResponseDTO> resources,
        String status,
        Double masteryScore
) implements Serializable {}
