package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.UUID;

public record MentorStudentSummaryDTO(
        UUID studentId,
        String fullName,
        String email,
        String username,
        String studentStatus,
        String status,
        Instant linkedAt,
        Double latestIrtScore,
        long completedAssessments
) {}
