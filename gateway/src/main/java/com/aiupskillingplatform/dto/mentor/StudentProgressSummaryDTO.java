package com.aiupskillingplatform.dto.mentor;

public record StudentProgressSummaryDTO(
        long completedRoadmapTopics,
        long completedRoadmapNodes,
        long unlockedSkills
) {}
