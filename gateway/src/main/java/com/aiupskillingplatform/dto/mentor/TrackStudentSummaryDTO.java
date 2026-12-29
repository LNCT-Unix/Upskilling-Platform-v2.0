package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.UUID;

public record TrackStudentSummaryDTO(
        UUID studentId,
        String fullName,
        String email,
        String username,
        String enrollmentStatus,
        Instant enrolledAt,
        int completedSkills,
        int pendingSkills,
        int totalSkills,
        double completionPercentage,
        Double latestIrtScore
) {}
