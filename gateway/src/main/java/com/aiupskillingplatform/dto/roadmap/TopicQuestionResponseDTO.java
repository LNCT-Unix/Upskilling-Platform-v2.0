package com.aiupskillingplatform.dto.roadmap;

import java.util.UUID;

public record TopicQuestionResponseDTO(
        String topicId,
        String topicName,
        UUID questionId,
        Integer questionNumber,
        String questionText
) {}
