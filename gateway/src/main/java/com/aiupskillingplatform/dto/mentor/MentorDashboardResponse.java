package com.aiupskillingplatform.dto.mentor;

public record MentorDashboardResponse(
        long totalStudents,
        long activeStudents,
        Double averageIrtScore,
        long studentsIncludedInAverage,
        long studentsCompletedIrt,
        long studentsNotAttemptedIrt
) {}
