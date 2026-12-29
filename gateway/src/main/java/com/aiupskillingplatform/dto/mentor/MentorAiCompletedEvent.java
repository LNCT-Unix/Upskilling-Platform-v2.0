package com.aiupskillingplatform.dto.mentor;

import com.fasterxml.jackson.databind.JsonNode;

public record MentorAiCompletedEvent(
        String jobId,
        String jobType,
        String status,
        JsonNode draftPayload,
        String errorMessage
) {}
