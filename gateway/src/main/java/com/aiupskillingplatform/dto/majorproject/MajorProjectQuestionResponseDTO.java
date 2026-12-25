package com.aiupskillingplatform.dto.majorproject;

import java.util.List;
import java.util.UUID;

public record MajorProjectQuestionResponseDTO(
        UUID id,
        UUID trackId,
        Integer questionNumber,
        String title,
        String questionText,
        List<String> requirements
) {}
