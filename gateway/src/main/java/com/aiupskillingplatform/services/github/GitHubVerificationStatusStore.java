package com.aiupskillingplatform.services.github;

import com.aiupskillingplatform.dto.github.GitHubQuestionsGeneratedEvent;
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
 * Tracks GitHub verification requests/sessions for status polling and guarantees
 * idempotent Kafka event processing per eventId/sessionId.
 */
@Component
public class GitHubVerificationStatusStore {

    private static final int MAX_ENTRIES = 5000;

    private final Map<String, TrackedSession> sessions = new ConcurrentHashMap<>();
    private final Map<String, TrackedSession> requests = new ConcurrentHashMap<>();
    private final Set<String> processedEventIds = ConcurrentHashMap.newKeySet();

    public GitHubVerificationStatusResponse markRequestQueued(
            String requestId,
            String userId,
            String topicOrMilestone,
            String skillSlug
    ) {
        evictIfNeeded();
        GitHubVerificationStatusResponse response = new GitHubVerificationStatusResponse(
                true,
                requestId,
                null,
                null,
                "QUEUED",
                false,
                null,
                null,
                null,
                null,
                topicOrMilestone,
                skillSlug,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                Instant.now()
        );
        requests.put(requestId, new TrackedSession(userId, skillSlug, response));
        return response;
    }

    public void markQuestionsGenerated(GitHubQuestionsGeneratedEvent event, String resolvedSkillSlug) {
        if (event == null) {
            return;
        }
        evictIfNeeded();

        TrackedSession existing = findExisting(event.requestId(), event.sessionId());
        GitHubVerificationStatusResponse prev = existing != null ? existing.response() : null;
        String ownerUserId = firstNonBlank(event.userId(), existing != null ? existing.userId() : null);
        String skillSlug = firstNonBlank(resolvedSkillSlug, existing != null ? existing.skillSlug() : null);
        String requestId = firstNonBlank(event.requestId(), prev != null ? prev.requestId() : null);
        boolean success = !"FAILED".equalsIgnoreCase(event.status());

        GitHubVerificationStatusResponse response = new GitHubVerificationStatusResponse(
                success,
                requestId,
                event.sessionId(),
                null,
                event.status(),
                true,
                event.repositoryFullName(),
                event.branch(),
                event.commitSha(),
                event.targetPath(),
                firstNonBlank(event.topicOrMilestone(), prev != null ? prev.topicOrMilestone() : null),
                skillSlug,
                prev != null ? prev.skillStatus() : null,
                event.attemptsUsed(),
                event.maxAttempts(),
                event.attemptsRemaining(),
                event.verification(),
                event.questions(),
                prev != null ? prev.evaluation() : null,
                event.errorMessage(),
                Instant.now()
        );
        saveTracked(requestId, event.sessionId(), new TrackedSession(ownerUserId, skillSlug, response));
    }

    public GitHubVerificationStatusResponse markSubmissionQueued(String sessionId, String userId) {
        evictIfNeeded();
        TrackedSession existing = sessions.get(sessionId);
        if (existing != null) {
            if (existing.userId() != null && !existing.userId().equals(userId)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Access denied to verification session");
            }
            if (isTerminalStatus(existing.response().status())) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Session is not awaiting answers (current status: " + existing.response().status() + ")"
                );
            }
        }

        GitHubVerificationStatusResponse prev = existing != null ? existing.response() : null;
        String skillSlug = existing != null ? existing.skillSlug() : null;
        String requestId = prev != null ? prev.requestId() : null;

        GitHubVerificationStatusResponse response = new GitHubVerificationStatusResponse(
                true,
                requestId,
                sessionId,
                prev != null ? prev.eventId() : null,
                "SUBMITTED",
                false,
                prev != null ? prev.repositoryFullName() : null,
                prev != null ? prev.branch() : null,
                prev != null ? prev.commitSha() : null,
                prev != null ? prev.targetPath() : null,
                prev != null ? prev.topicOrMilestone() : null,
                skillSlug,
                prev != null ? prev.skillStatus() : null,
                prev != null ? prev.attemptsUsed() : null,
                prev != null ? prev.maxAttempts() : null,
                prev != null ? prev.attemptsRemaining() : null,
                prev != null ? prev.verification() : null,
                prev != null ? prev.questions() : null,
                prev != null ? prev.evaluation() : null,
                null,
                Instant.now()
        );
        saveTracked(requestId, sessionId, new TrackedSession(userId, skillSlug, response));
        return response;
    }

    public String getRegisteredSkillSlug(String requestId, String sessionId) {
        TrackedSession existing = findExisting(requestId, sessionId);
        return existing != null ? existing.skillSlug() : null;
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
            if (existing != null && existing.response().kafkaSynced() && isTerminalStatus(existing.response().status())) {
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
        GitHubVerificationCompletedEvent.Payload p = event != null ? event.resolvePayload() : null;
        if (p == null || (p.sessionId() == null && event.requestId() == null)) {
            return;
        }
        evictIfNeeded();

        TrackedSession existing = findExisting(event.requestId(), p.sessionId());
        if (existing != null) {
            if (existing.userId() != null && p.userId() != null && !existing.userId().equals(p.userId())) {
                return;
            }
            if (existing.response() != null
                    && isTerminalStatus(existing.response().status())
                    && "FAILED".equalsIgnoreCase(p.status())) {
                return;
            }
        }

        GitHubVerificationStatusResponse prev = existing != null ? existing.response() : null;
        String ownerUserId = firstNonBlank(existing != null ? existing.userId() : null, p.userId());
        String skillSlug = firstNonBlank(resolvedSkillSlug, existing != null ? existing.skillSlug() : null);
        String requestId = firstNonBlank(event.requestId(), prev != null ? prev.requestId() : null);
        boolean success = !"FAILED".equalsIgnoreCase(p.status());

        GitHubVerificationStatusResponse response = new GitHubVerificationStatusResponse(
                success,
                requestId,
                p.sessionId(),
                event.eventId(),
                p.status(),
                true,
                firstNonBlank(p.repositoryFullName(), prev != null ? prev.repositoryFullName() : null),
                firstNonBlank(p.branch(), prev != null ? prev.branch() : null),
                firstNonBlank(p.commitSha(), prev != null ? prev.commitSha() : null),
                firstNonBlank(p.targetPath(), prev != null ? prev.targetPath() : null),
                firstNonBlank(p.topicOrMilestone(), prev != null ? prev.topicOrMilestone() : null),
                skillSlug,
                skillStatus != null ? skillStatus : (prev != null ? prev.skillStatus() : null),
                event.attemptsUsed() != null ? event.attemptsUsed() : (prev != null ? prev.attemptsUsed() : null),
                event.maxAttempts() != null ? event.maxAttempts() : (prev != null ? prev.maxAttempts() : null),
                event.attemptsRemaining() != null ? event.attemptsRemaining() : (prev != null ? prev.attemptsRemaining() : null),
                prev != null ? prev.verification() : null,
                prev != null ? prev.questions() : null,
                p.evaluation(),
                event.errorMessage(),
                Instant.now()
        );
        saveTracked(requestId, p.sessionId(), new TrackedSession(ownerUserId, skillSlug, response));
    }

    public GitHubVerificationStatusResponse getStatusByRequestId(String requestId, UUID userId) {
        if (requestId == null || requestId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "requestId is required");
        }
        return getAuthorizedResponse(requests.get(requestId.trim()), userId,
                "No verification request found for requestId: " + requestId);
    }

    public GitHubVerificationStatusResponse getStatus(String sessionId, UUID userId) {
        if (sessionId == null || sessionId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "sessionId is required");
        }
        return getAuthorizedResponse(sessions.get(sessionId.trim()), userId,
                "No verification session status found for sessionId: " + sessionId);
    }

    public List<GitHubVerificationStatusResponse> getSessionsForUser(UUID userId) {
        String userIdStr = userId.toString();
        return sessions.values().stream()
                .filter(t -> userIdStr.equals(t.userId()))
                .map(TrackedSession::response)
                .sorted(Comparator.comparing(GitHubVerificationStatusResponse::updatedAt).reversed())
                .toList();
    }

    private GitHubVerificationStatusResponse getAuthorizedResponse(
            TrackedSession tracked,
            UUID userId,
            String notFoundMessage
    ) {
        if (tracked == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, notFoundMessage);
        }
        if (tracked.userId() != null && !tracked.userId().equals(userId.toString())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Access denied to verification session");
        }
        return tracked.response();
    }

    private TrackedSession findExisting(String requestId, String sessionId) {
        if (sessionId != null && !sessionId.isBlank()) {
            TrackedSession bySession = sessions.get(sessionId.trim());
            if (bySession != null) {
                return bySession;
            }
        }
        if (requestId != null && !requestId.isBlank()) {
            return requests.get(requestId.trim());
        }
        return null;
    }

    private void saveTracked(String requestId, String sessionId, TrackedSession tracked) {
        if (sessionId != null && !sessionId.isBlank()) {
            sessions.put(sessionId.trim(), tracked);
        }
        if (requestId != null && !requestId.isBlank()) {
            requests.put(requestId.trim(), tracked);
        }
    }

    private boolean isTerminalStatus(String status) {
        return "PASSED".equalsIgnoreCase(status)
                || "FAILED".equalsIgnoreCase(status)
                || "CODE_REJECTED".equalsIgnoreCase(status);
    }

    private String firstNonBlank(String primary, String fallback) {
        return (primary != null && !primary.isBlank()) ? primary : fallback;
    }

    private void evictIfNeeded() {
        evictOldestIfFull(sessions);
        evictOldestIfFull(requests);
    }

    private void evictOldestIfFull(Map<String, TrackedSession> map) {
        while (map.size() >= MAX_ENTRIES) {
            String oldestKey = map.entrySet().stream()
                    .min(Comparator.comparing(e -> e.getValue().response().updatedAt()))
                    .map(Map.Entry::getKey)
                    .orElse(null);
            if (oldestKey == null) {
                break;
            }
            map.remove(oldestKey);
        }
    }

    private record TrackedSession(String userId, String skillSlug, GitHubVerificationStatusResponse response) {}
}
