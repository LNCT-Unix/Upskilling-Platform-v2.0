package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.UUID;

public record StudentIrtAttemptDTO(
        UUID attemptId,
        UUID trackId,
        String trackName,
        String status,
        Integer totalQuestions,
        Integer answeredQuestions,
        Long correctCount,
        Double score,
        Instant startedAt,
        Instant completedAt
) {}
