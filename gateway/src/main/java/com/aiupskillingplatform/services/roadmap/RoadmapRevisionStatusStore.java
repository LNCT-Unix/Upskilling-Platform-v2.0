package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapCompletedEvent;
import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapPayloadDTO;
import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapStatusResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Tracks async revision roadmap generation status by requestId for status polling.
 */
@Component
public class RoadmapRevisionStatusStore {

    private static final int MAX_ENTRIES = 5000;

    private final Map<String, TrackedStatus> statuses = new ConcurrentHashMap<>();

    public RevisionRoadmapStatusResponse markQueued(RevisionRoadmapPayloadDTO payload) {
        evictIfNeeded();
        RevisionRoadmapStatusResponse response = new RevisionRoadmapStatusResponse(
                true,
                "QUEUED",
                payload.getRequestId(),
                payload.getAttemptId(),
                payload.getSkillSlug(),
                null,
                "Revision roadmap generation queued",
                Instant.now()
        );
        statuses.put(payload.getRequestId(), new TrackedStatus(payload.getUserId(), response));
        return response;
    }

    public void markFromEvent(RevisionRoadmapCompletedEvent event) {
        if (event == null || event.requestId() == null || event.requestId().isBlank()) {
            return;
        }
        evictIfNeeded();
        boolean completed = !"FAILED".equalsIgnoreCase(event.status());
        String normalizedStatus = completed ? "COMPLETED" : "FAILED";
        String message = completed
                ? "Revision roadmap generated"
                : (event.errorMessage() != null && !event.errorMessage().isBlank()
                        ? event.errorMessage()
                        : "Revision roadmap generation failed");

        RevisionRoadmapStatusResponse response = new RevisionRoadmapStatusResponse(
                completed,
                normalizedStatus,
                event.requestId(),
                event.attemptId(),
                event.skillSlug(),
                event.adaptationId(),
                message,
                Instant.now()
        );

        TrackedStatus existing = statuses.get(event.requestId());
        String ownerUserId = event.userId() != null && !event.userId().isBlank()
                ? event.userId()
                : (existing != null ? existing.userId() : null);

        statuses.put(event.requestId(), new TrackedStatus(ownerUserId, response));
    }

    public RevisionRoadmapStatusResponse getStatus(String requestId, UUID userId) {
        if (requestId == null || requestId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "requestId is required");
        }
        TrackedStatus tracked = statuses.get(requestId.trim());
        if (tracked == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No revision request found for requestId: " + requestId);
        }
        if (tracked.userId() != null && !tracked.userId().equals(userId.toString())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Access denied to revision request");
        }
        return tracked.response();
    }

    private void evictIfNeeded() {
        if (statuses.size() >= MAX_ENTRIES) {
            statuses.clear();
        }
    }

    private record TrackedStatus(String userId, RevisionRoadmapStatusResponse response) {}
}
