package com.aiupskillingplatform.dto.roadmap;

import java.io.Serializable;
import java.util.List;
import java.util.UUID;

public record MentorRoadmapResponseDTO(
        UUID trackId,
        String trackName,
        String trackSlug,
        String description,
        UUID mentorId,
        String status,
        List<MentorRoadmapCategoryDTO> categories
) implements Serializable {}
