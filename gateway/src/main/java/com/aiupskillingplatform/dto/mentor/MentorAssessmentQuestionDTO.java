package com.aiupskillingplatform.dto.mentor;

import java.time.Instant;
import java.util.UUID;

public record MentorAssessmentQuestionDTO(
        UUID id,
        String questionText,
        String questionType,
        Object options,
        String correctAnswer,
        String explanation,
        String difficulty,
        Double difficultyParameter,
        boolean active,
        Instant createdAt
) {}
