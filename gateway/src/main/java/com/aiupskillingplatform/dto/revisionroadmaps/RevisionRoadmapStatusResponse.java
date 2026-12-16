package com.aiupskillingplatform.dto.revisionroadmaps;

import java.time.Instant;

/**
 * Response returned when queueing a revision roadmap generation request via Kafka
 * or polling its status by requestId.
 */
public record RevisionRoadmapStatusResponse(
        boolean success,
        String status,
        String requestId,
        String attemptId,
        String skillSlug,
        String adaptationId,
        String message,
        Instant updatedAt
) {}
