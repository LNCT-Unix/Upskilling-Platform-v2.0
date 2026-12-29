package com.aiupskillingplatform.dto.mentor;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.UUID;

public record MentorAiJobResponse(
        UUID jobId,
        String jobType,
        UUID trackId,
        UUID skillId,
        String status,
        JsonNode draftPayload,
        String errorMessage,
        int retryCount,
        Instant createdAt,
        Instant updatedAt,
        Instant completedAt
) {}
