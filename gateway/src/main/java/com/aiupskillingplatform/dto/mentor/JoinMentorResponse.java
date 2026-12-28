package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.UUID;

public record JoinMentorResponse(
        UUID linkId,
        UUID mentorId,
        String mentorName,
        UUID studentId,
        String status,
        Instant linkedAt
) {}
