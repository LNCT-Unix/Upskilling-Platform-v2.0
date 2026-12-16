package com.aiupskillingplatform.dto.revisionroadmaps;

/**
 * Event published by revision-roadmap-service to roadmap.revision.completed
 * after processing a failed milestone adaptation request.
 */
public record RevisionRoadmapCompletedEvent(
        String requestId,
        String userId,
        String attemptId,
        String skillId,
        String skillSlug,
        String adaptationId,
        String status,
        String errorMessage
) {}
