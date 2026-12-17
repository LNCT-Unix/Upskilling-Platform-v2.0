package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.dto.auth.SessionResponse;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.entities.UserSession;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.UserSessionRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

/**
 * Manages per-device server-side sessions and opaque refresh-token rotation.
 *
 * <p>Concurrency &amp; Reuse-Detection Trade-off:
 * Instead of maintaining a separate table of all historical refresh-token hashes, each
 * {@link UserSession} stores {@code refreshTokenHash} (current) and
 * {@code previousRefreshTokenHash} + {@code rotatedAt} (immediately preceding token).
 * Rotation uses an atomic conditional {@code UPDATE ... WHERE refresh_token_hash = :expectedHash}.
 * If a second concurrent request arrives within a short 5-second grace window of {@code rotatedAt}
 * with {@code previousRefreshTokenHash}, it is treated as a simultaneous multi-tab race and
 * rejected without revoking the session. Any replay of {@code previousRefreshTokenHash} after
 * the 5-second window is treated as confirmed token reuse and revokes the entire session.</p>
 */
@Slf4j
@Service
public class UserSessionService {

    private static final Duration CONCURRENCY_GRACE_WINDOW = Duration.ofSeconds(5);
    private static final Duration LAST_ACCESSED_DEBOUNCE = Duration.ofMinutes(5);
    private static final Duration CLEANUP_RETENTION = Duration.ofDays(7);
    private static final int SECRET_BYTE_LENGTH = 32;

    private final UserSessionRepository userSessionRepository;
    private final long refreshExpirationMs;
    private final SecureRandom secureRandom = new SecureRandom();

    public record CreatedSession(UUID sessionId, String rawRefreshToken) {}

    public enum RefreshOutcome {
        SUCCESS,
        CONCURRENT_CONFLICT,
        INVALID_CLEAR_COOKIES
    }

    public record RefreshResult(
            RefreshOutcome outcome,
            User user,
            UUID sessionId,
            String newRawRefreshToken
    ) {
        public static RefreshResult success(User user, UUID sessionId, String newRawRefreshToken) {
            return new RefreshResult(RefreshOutcome.SUCCESS, user, sessionId, newRawRefreshToken);
        }

        public static RefreshResult concurrentConflict() {
            return new RefreshResult(RefreshOutcome.CONCURRENT_CONFLICT, null, null, null);
        }

        public static RefreshResult invalidClearCookies() {
            return new RefreshResult(RefreshOutcome.INVALID_CLEAR_COOKIES, null, null, null);
        }
    }

    public UserSessionService(
            UserSessionRepository userSessionRepository,
            @Value("${jwt.refresh-expiration-ms:2592000000}") long refreshExpirationMs
    ) {
        this.userSessionRepository = userSessionRepository;
        this.refreshExpirationMs = refreshExpirationMs;
    }

    public long getRefreshExpirationSeconds() {
        return Math.max(1L, refreshExpirationMs / 1000L);
    }

    @Transactional
    public CreatedSession createSession(User user, String userAgent, String ipAddress) {
        Instant now = Instant.now();
        UUID sessionId = UUID.randomUUID();
        String secret = generateRandomSecret();
        String tokenHash = sha256Hex(secret);

        UserSession session = new UserSession();
        session.setId(sessionId);
        session.setUser(user);
        session.setRefreshTokenHash(tokenHash);
        session.setUserAgent(truncate(userAgent, 512));
        session.setIpAddress(truncate(ipAddress, 45));
        session.setCreatedAt(now);
        session.setLastAccessedAt(now);
        session.setExpiresAt(now.plusMillis(refreshExpirationMs));

        userSessionRepository.save(session);
        return new CreatedSession(sessionId, formatToken(sessionId, secret));
    }

    @Transactional
    public boolean isSessionActive(UUID sessionId, UUID userId) {
        if (sessionId == null || userId == null) {
            return false;
        }
        Instant now = Instant.now();
        boolean active = userSessionRepository
                .existsByIdAndUserIdAndRevokedAtIsNullAndExpiresAtAfter(sessionId, userId, now);
        if (active) {
            userSessionRepository.touchLastAccessedIfStale(
                    sessionId,
                    now,
                    now.minus(LAST_ACCESSED_DEBOUNCE)
            );
        }
        return active;
    }

    @Transactional
    public RefreshResult rotateRefreshToken(String rawRefreshToken) {
        ParsedToken parsed = parseToken(rawRefreshToken);
        if (parsed == null) {
            return RefreshResult.invalidClearCookies();
        }

        Instant now = Instant.now();
        String incomingHash = sha256Hex(parsed.secret());
        String newSecret = generateRandomSecret();
        String newHash = sha256Hex(newSecret);

        int updated = userSessionRepository.rotateRefreshTokenAtomic(
                parsed.sessionId(),
                incomingHash,
                newHash,
                now
        );

        UserSession session = userSessionRepository.findByIdWithUser(parsed.sessionId()).orElse(null);
        if (session == null) {
            return RefreshResult.invalidClearCookies();
        }

        if (updated == 1) {
            User user = session.getUser();
            if (user.getStatus() != UserStatus.ACTIVE) {
                userSessionRepository.revokeById(parsed.sessionId(), now);
                return RefreshResult.invalidClearCookies();
            }
            return RefreshResult.success(
                    user,
                    parsed.sessionId(),
                    formatToken(parsed.sessionId(), newSecret)
            );
        }

        if (session.getRevokedAt() != null || !session.getExpiresAt().isAfter(now)) {
            return RefreshResult.invalidClearCookies();
        }

        if (incomingHash.equals(session.getPreviousRefreshTokenHash())) {
            Instant rotatedAt = session.getRotatedAt();
            if (rotatedAt != null && rotatedAt.plus(CONCURRENCY_GRACE_WINDOW).isAfter(now)) {
                log.debug("Concurrent refresh conflict within grace window for session {}", parsed.sessionId());
                return RefreshResult.concurrentConflict();
            }
            log.warn("Confirmed refresh-token reuse detected for session {}; revoking session", parsed.sessionId());
            userSessionRepository.revokeById(parsed.sessionId(), now);
            return RefreshResult.invalidClearCookies();
        }

        return RefreshResult.invalidClearCookies();
    }

    @Transactional(readOnly = true)
    public List<SessionResponse> listActiveSessions(UUID userId, UUID currentSessionId) {
        Instant now = Instant.now();
        return userSessionRepository
                .findByUserIdAndRevokedAtIsNullAndExpiresAtAfterOrderByLastAccessedAtDesc(userId, now)
                .stream()
                .map(s -> new SessionResponse(
                        s.getId(),
                        s.getUserAgent(),
                        s.getIpAddress(),
                        s.getCreatedAt(),
                        s.getLastAccessedAt(),
                        s.getExpiresAt(),
                        s.getId().equals(currentSessionId)
                ))
                .toList();
    }

    @Transactional
    public void revokeSession(UUID sessionId) {
        if (sessionId != null) {
            userSessionRepository.revokeById(sessionId, Instant.now());
        }
    }

    @Transactional
    public boolean revokeUserSession(UUID sessionId, UUID userId) {
        if (sessionId == null || userId == null) {
            return false;
        }
        return userSessionRepository.revokeByIdAndUserId(sessionId, userId, Instant.now()) > 0;
    }

    @Transactional
    public int revokeAllSessions(UUID userId) {
        if (userId == null) {
            return 0;
        }
        return userSessionRepository.revokeAllByUserId(userId, Instant.now());
    }

    public UUID extractSessionIdFromRawRefreshToken(String rawRefreshToken) {
        ParsedToken parsed = parseToken(rawRefreshToken);
        return parsed != null ? parsed.sessionId() : null;
    }

    @Scheduled(cron = "0 0 3 * * *")
    @Transactional
    public void cleanupExpiredSessions() {
        Instant cutoff = Instant.now().minus(CLEANUP_RETENTION);
        int deleted = userSessionRepository.deleteExpiredOrRevokedBefore(cutoff);
        if (deleted > 0) {
            log.info("Cleaned up {} expired or revoked user_sessions rows", deleted);
        }
    }

    private String generateRandomSecret() {
        byte[] bytes = new byte[SECRET_BYTE_LENGTH];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", e);
        }
    }

    private String formatToken(UUID sessionId, String secret) {
        return sessionId + "." + secret;
    }

    private ParsedToken parseToken(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            return null;
        }
        int dotIndex = rawToken.indexOf('.');
        if (dotIndex <= 0 || dotIndex >= rawToken.length() - 1) {
            return null;
        }
        try {
            UUID sessionId = UUID.fromString(rawToken.substring(0, dotIndex));
            String secret = rawToken.substring(dotIndex + 1);
            if (secret.isBlank()) {
                return null;
            }
            return new ParsedToken(sessionId, secret);
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private String truncate(String value, int maxLength) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.length() <= maxLength ? trimmed : trimmed.substring(0, maxLength);
    }

    private record ParsedToken(UUID sessionId, String secret) {}
}
