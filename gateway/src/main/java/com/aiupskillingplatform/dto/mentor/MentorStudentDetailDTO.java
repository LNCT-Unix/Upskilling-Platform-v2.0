package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record MentorStudentDetailDTO(
        UUID studentId,
        String fullName,
        String email,
        String username,
        String profilePictureUrl,
        String bio,
        String studentStatus,
        String linkStatus,
        Instant linkedAt,
        Double latestIrtScore,
        List<StudentIrtAttemptDTO> irtAttempts,
        StudentProgressSummaryDTO progressSummary
) {}
