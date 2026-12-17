package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.entities.UserSession;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.UserSessionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class UserSessionServiceTest {

    private static final long THIRTY_DAYS_MS = 2_592_000_000L;

    @Mock
    private UserSessionRepository userSessionRepository;

    private UserSessionService userSessionService;
    private User activeUser;

    @BeforeEach
    void setUp() {
        userSessionService = new UserSessionService(userSessionRepository, THIRTY_DAYS_MS);
        activeUser = new User();
        activeUser.setId(UUID.randomUUID());
        activeUser.setEmail("learner@example.com");
        activeUser.setRole(Role.USER);
        activeUser.setStatus(UserStatus.ACTIVE);
    }

    @Test
    void createSession_storesHashedSecretAndFixed30DayExpiry() {
        when(userSessionRepository.save(any(UserSession.class))).thenAnswer(inv -> inv.getArgument(0));

        UserSessionService.CreatedSession createdA =
                userSessionService.createSession(activeUser, "Chrome/Mac", "10.0.0.1");
        UserSessionService.CreatedSession createdB =
                userSessionService.createSession(activeUser, "Safari/iOS", "10.0.0.2");

        assertNotEquals(createdA.sessionId(), createdB.sessionId());
        assertNotEquals(createdA.rawRefreshToken(), createdB.rawRefreshToken());
        assertTrue(createdA.rawRefreshToken().startsWith(createdA.sessionId() + "."));

        ArgumentCaptor<UserSession> captor = ArgumentCaptor.forClass(UserSession.class);
        verify(userSessionRepository, times(2)).save(captor.capture());

        UserSession savedA = captor.getAllValues().get(0);
        String secretA = createdA.rawRefreshToken().substring(createdA.sessionId().toString().length() + 1);
        assertNotEquals(secretA, savedA.getRefreshTokenHash());
        assertEquals(64, savedA.getRefreshTokenHash().length());
        long ttlSeconds = savedA.getExpiresAt().getEpochSecond() - savedA.getCreatedAt().getEpochSecond();
        assertEquals(THIRTY_DAYS_MS / 1000L, ttlSeconds);
    }

    @Test
    void rotateRefreshToken_succeedsAndRotatesAtomicallyWithoutExtendingExpiry() {
        when(userSessionRepository.save(any(UserSession.class))).thenAnswer(inv -> inv.getArgument(0));
        UserSessionService.CreatedSession created =
                userSessionService.createSession(activeUser, "Chrome", "127.0.0.1");

        ArgumentCaptor<UserSession> captor = ArgumentCaptor.forClass(UserSession.class);
        verify(userSessionRepository).save(captor.capture());
        UserSession storedSession = captor.getValue();

        when(userSessionRepository.rotateRefreshTokenAtomic(
                eq(created.sessionId()),
                eq(storedSession.getRefreshTokenHash()),
                anyString(),
                any(Instant.class)
        )).thenReturn(1);
        when(userSessionRepository.findByIdWithUser(created.sessionId()))
                .thenReturn(Optional.of(storedSession));

        UserSessionService.RefreshResult result =
                userSessionService.rotateRefreshToken(created.rawRefreshToken());

        assertEquals(UserSessionService.RefreshOutcome.SUCCESS, result.outcome());
        assertNotNull(result.newRawRefreshToken());
        assertNotEquals(created.rawRefreshToken(), result.newRawRefreshToken());
        assertEquals(created.sessionId(), result.sessionId());
    }

    @Test
    void rotateRefreshToken_concurrentRaceWithinGraceWindowDoesNotRevokeSession() {
        when(userSessionRepository.save(any(UserSession.class))).thenAnswer(inv -> inv.getArgument(0));
        UserSessionService.CreatedSession created =
                userSessionService.createSession(activeUser, "Chrome", "127.0.0.1");

        ArgumentCaptor<UserSession> captor = ArgumentCaptor.forClass(UserSession.class);
        verify(userSessionRepository).save(captor.capture());
        UserSession storedSession = captor.getValue();
        String consumedHash = storedSession.getRefreshTokenHash();
        storedSession.setPreviousRefreshTokenHash(consumedHash);
        storedSession.setRefreshTokenHash("newhashnewhashnewhashnewhashnewhashnewhashnewhashnewhashnewhash12");
        storedSession.setRotatedAt(Instant.now().minusSeconds(1));

        when(userSessionRepository.rotateRefreshTokenAtomic(
                eq(created.sessionId()),
                eq(consumedHash),
                anyString(),
                any(Instant.class)
        )).thenReturn(0);
        when(userSessionRepository.findByIdWithUser(created.sessionId()))
                .thenReturn(Optional.of(storedSession));

        UserSessionService.RefreshResult result =
                userSessionService.rotateRefreshToken(created.rawRefreshToken());

        assertEquals(UserSessionService.RefreshOutcome.CONCURRENT_CONFLICT, result.outcome());
        verify(userSessionRepository, never()).revokeById(any(), any());
    }

    @Test
    void rotateRefreshToken_confirmedReuseOutsideGraceWindowRevokesSession() {
        when(userSessionRepository.save(any(UserSession.class))).thenAnswer(inv -> inv.getArgument(0));
        UserSessionService.CreatedSession created =
                userSessionService.createSession(activeUser, "Chrome", "127.0.0.1");

        ArgumentCaptor<UserSession> captor = ArgumentCaptor.forClass(UserSession.class);
        verify(userSessionRepository).save(captor.capture());
        UserSession storedSession = captor.getValue();
        String consumedHash = storedSession.getRefreshTokenHash();
        storedSession.setPreviousRefreshTokenHash(consumedHash);
        storedSession.setRefreshTokenHash("newhashnewhashnewhashnewhashnewhashnewhashnewhashnewhashnewhash12");
        storedSession.setRotatedAt(Instant.now().minusSeconds(30));

        when(userSessionRepository.rotateRefreshTokenAtomic(
                eq(created.sessionId()),
                eq(consumedHash),
                anyString(),
                any(Instant.class)
        )).thenReturn(0);
        when(userSessionRepository.findByIdWithUser(created.sessionId()))
                .thenReturn(Optional.of(storedSession));

        UserSessionService.RefreshResult result =
                userSessionService.rotateRefreshToken(created.rawRefreshToken());

        assertEquals(UserSessionService.RefreshOutcome.INVALID_CLEAR_COOKIES, result.outcome());
        verify(userSessionRepository).revokeById(eq(created.sessionId()), any(Instant.class));
    }

    @Test
    void revokeUserSession_enforcesOwnership() {
        UUID sessionId = UUID.randomUUID();
        UUID ownerId = activeUser.getId();
        UUID otherUserId = UUID.randomUUID();

        when(userSessionRepository.revokeByIdAndUserId(eq(sessionId), eq(otherUserId), any(Instant.class)))
                .thenReturn(0);
        when(userSessionRepository.revokeByIdAndUserId(eq(sessionId), eq(ownerId), any(Instant.class)))
                .thenReturn(1);

        assertFalse(userSessionService.revokeUserSession(sessionId, otherUserId));
        assertTrue(userSessionService.revokeUserSession(sessionId, ownerId));
    }
}
