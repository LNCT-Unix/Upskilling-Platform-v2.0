package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.UUID;

public record StudentTrackEnrollmentResponse(
        UUID enrollmentId,
        UUID studentId,
        UUID trackId,
        String trackSlug,
        String trackName,
        String status,
        Instant enrolledAt
) {}
