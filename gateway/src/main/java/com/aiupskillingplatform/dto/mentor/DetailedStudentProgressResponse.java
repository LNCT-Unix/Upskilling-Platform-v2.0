package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record DetailedStudentProgressResponse(
        UUID studentId,
        String fullName,
        String email,
        String username,
        String profilePictureUrl,
        String bio,
        String studentStatus,
        String linkStatus,
        Instant linkedAt,
        UUID trackId,
        String trackName,
        String enrollmentStatus,
        Instant enrolledAt,
        int totalSkills,
        int completedSkills,
        int pendingSkills,
        double completionPercentage,
        long unlockedSkills,
        long completedRoadmapTopics,
        long completedRoadmapNodes,
        Double latestIrtScore,
        List<SkillMasteryItem> skillMasteries,
        List<StudentIrtAttemptDTO> irtAttempts
) {
    public record SkillMasteryItem(
            UUID skillId,
            String name,
            String slug,
            String difficultyLevel,
            String status,
            Double masteryScore,
            Instant updatedAt
    ) {}
}
