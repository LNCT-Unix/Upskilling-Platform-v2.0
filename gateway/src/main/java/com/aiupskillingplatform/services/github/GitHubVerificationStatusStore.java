package com.aiupskillingplatform.services.github;

import com.aiupskillingplatform.dto.github.GitHubVerificationCompletedEvent;
import com.aiupskillingplatform.dto.github.GitHubVerificationStatusResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Tracks GitHub verification sessions by sessionId for status polling and guarantees
 * idempotent Kafka event processing per eventId/sessionId.
 */
@Component
public class GitHubVerificationStatusStore {

    private static final int MAX_ENTRIES = 5000;

    private final Map<String, TrackedSession> sessions = new ConcurrentHashMap<>();
    private final Set<String> processedEventIds = ConcurrentHashMap.newKeySet();

    public void registerStartedSession(
            String sessionId,
            String userId,
            String status,
            String topicOrMilestone,
            String skillSlug
    ) {
        if (sessionId == null || sessionId.isBlank()) {
            return;
        }
        evictIfNeeded();
        GitHubVerificationStatusResponse response = new GitHubVerificationStatusResponse(
                true,
                sessionId,
                null,
                status != null ? status : "PENDING_QUIZ",
                false,
                null,
                null,
                null,
                topicOrMilestone,
                skillSlug,
                null,
                null,
                Instant.now()
        );
        sessions.put(sessionId, new TrackedSession(userId, skillSlug, response));
    }

    public void recordSubmitResult(String sessionId, String userId, String status) {
        if (sessionId == null || sessionId.isBlank()) {
            return;
        }
        TrackedSession existing = sessions.get(sessionId);
        // If Kafka already synced this session before the HTTP response finished parsing, keep Kafka state.
        if (existing != null && existing.response().kafkaSynced()) {
            return;
        }
        evictIfNeeded();
        GitHubVerificationStatusResponse prev = existing != null ? existing.response() : null;
        String skillSlug = existing != null ? existing.skillSlug() : null;
        String ownerUserId = userId != null ? userId : (existing != null ? existing.userId() : null);

        GitHubVerificationStatusResponse response = new GitHubVerificationStatusResponse(
                true,
                sessionId,
                prev != null ? prev.eventId() : null,
                status != null ? status : (prev != null ? prev.status() : "SUBMITTED"),
                false,
                prev != null ? prev.repositoryFullName() : null,
                prev != null ? prev.branch() : null,
                prev != null ? prev.commitSha() : null,
                prev != null ? prev.topicOrMilestone() : null,
                skillSlug,
                prev != null ? prev.skillStatus() : null,
                prev != null ? prev.evaluation() : null,
                Instant.now()
        );
        sessions.put(sessionId, new TrackedSession(ownerUserId, skillSlug, response));
    }

    public String getRegisteredSkillSlug(String sessionId) {
        if (sessionId == null) {
            return null;
        }
        TrackedSession tracked = sessions.get(sessionId);
        return tracked != null ? tracked.skillSlug() : null;
    }

    /**
     * Returns true if this Kafka event/session has not been processed yet.
     */
    public boolean markEventProcessingIfNew(String eventId, String sessionId) {
        if (eventId != null && !eventId.isBlank() && !processedEventIds.add(eventId)) {
            return false;
        }
        if (sessionId != null) {
            TrackedSession existing = sessions.get(sessionId);
            if (existing != null && existing.response().kafkaSynced()) {
                return false;
            }
        }
        if (processedEventIds.size() >= MAX_ENTRIES) {
            processedEventIds.clear();
        }
        return true;
    }

    public void markFromKafkaEvent(
            GitHubVerificationCompletedEvent event,
            String resolvedSkillSlug,
            String skillStatus
    ) {
        if (event == null || event.payload() == null || event.payload().sessionId() == null) {
            return;
        }
        evictIfNeeded();
        GitHubVerificationCompletedEvent.Payload p = event.payload();
        TrackedSession existing = sessions.get(p.sessionId());
        String ownerUserId = p.userId() != null && !p.userId().isBlank()
                ? p.userId()
                : (existing != null ? existing.userId() : null);
        String skillSlug = resolvedSkillSlug != null
                ? resolvedSkillSlug
                : (existing != null ? existing.skillSlug() : null);

        GitHubVerificationStatusResponse response = new GitHubVerificationStatusResponse(
                true,
                p.sessionId(),
                event.eventId(),
                p.status(),
                true,
                p.repositoryFullName(),
                p.branch(),
                p.commitSha(),
                p.topicOrMilestone(),
                skillSlug,
                skillStatus,
                p.evaluation(),
                Instant.now()
        );
        sessions.put(p.sessionId(), new TrackedSession(ownerUserId, skillSlug, response));
    }

    public GitHubVerificationStatusResponse getStatus(String sessionId, UUID userId) {
        if (sessionId == null || sessionId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "sessionId is required");
        }
        TrackedSession tracked = sessions.get(sessionId.trim());
        if (tracked == null) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND,
                    "No verification session status found for sessionId: " + sessionId
            );
        }
        if (tracked.userId() != null && !tracked.userId().equals(userId.toString())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Access denied to verification session");
        }
        return tracked.response();
    }

    public List<GitHubVerificationStatusResponse> getSessionsForUser(UUID userId) {
        String userIdStr = userId.toString();
        return sessions.values().stream()
                .filter(t -> userIdStr.equals(t.userId()))
                .map(TrackedSession::response)
                .sorted(Comparator.comparing(GitHubVerificationStatusResponse::updatedAt).reversed())
                .toList();
    }

    private void evictIfNeeded() {
        if (sessions.size() >= MAX_ENTRIES) {
            sessions.clear();
        }
    }

    private record TrackedSession(String userId, String skillSlug, GitHubVerificationStatusResponse response) {}
}
