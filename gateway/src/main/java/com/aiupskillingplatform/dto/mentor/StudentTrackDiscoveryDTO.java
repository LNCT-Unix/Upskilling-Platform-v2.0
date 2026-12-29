package com.aiupskillingplatform.dto.mentor;

import java.util.List;
import java.util.UUID;

public record StudentTrackDiscoveryDTO(
        UUID trackId,
        String trackName,
        String trackSlug,
        String description,
        UUID mentorId,
        String mentorName,
        String enrollmentStatus,
        List<SkillSummary> skills
) {
    public record SkillSummary(
            UUID skillId,
            String name,
            String slug,
            String difficultyLevel,
            Integer sortOrder
    ) {}
}
