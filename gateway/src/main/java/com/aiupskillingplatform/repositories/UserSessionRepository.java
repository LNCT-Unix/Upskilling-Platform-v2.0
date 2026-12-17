package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.UserSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserSessionRepository extends JpaRepository<UserSession, UUID> {

    @Query("""
            SELECT s FROM UserSession s
            JOIN FETCH s.user u
            WHERE s.id = :sessionId
            """)
    Optional<UserSession> findByIdWithUser(@Param("sessionId") UUID sessionId);

    boolean existsByIdAndUserIdAndRevokedAtIsNullAndExpiresAtAfter(
            UUID id,
            UUID userId,
            Instant now
    );

    List<UserSession> findByUserIdAndRevokedAtIsNullAndExpiresAtAfterOrderByLastAccessedAtDesc(
            UUID userId,
            Instant now
    );

    @Modifying
    @Query("""
            UPDATE UserSession s
            SET s.previousRefreshTokenHash = s.refreshTokenHash,
                s.refreshTokenHash = :newHash,
                s.rotatedAt = :now,
                s.lastAccessedAt = :now
            WHERE s.id = :sessionId
              AND s.revokedAt IS NULL
              AND s.refreshTokenHash = :expectedHash
              AND s.expiresAt > :now
            """)
    int rotateRefreshTokenAtomic(
            @Param("sessionId") UUID sessionId,
            @Param("expectedHash") String expectedHash,
            @Param("newHash") String newHash,
            @Param("now") Instant now
    );

    @Modifying
    @Query("""
            UPDATE UserSession s
            SET s.lastAccessedAt = :now
            WHERE s.id = :sessionId
              AND s.revokedAt IS NULL
              AND s.lastAccessedAt < :threshold
            """)
    int touchLastAccessedIfStale(
            @Param("sessionId") UUID sessionId,
            @Param("now") Instant now,
            @Param("threshold") Instant threshold
    );

    @Modifying
    @Query("""
            UPDATE UserSession s
            SET s.revokedAt = :now
            WHERE s.id = :sessionId
              AND s.revokedAt IS NULL
            """)
    int revokeById(@Param("sessionId") UUID sessionId, @Param("now") Instant now);

    @Modifying
    @Query("""
            UPDATE UserSession s
            SET s.revokedAt = :now
            WHERE s.id = :sessionId
              AND s.user.id = :userId
              AND s.revokedAt IS NULL
            """)
    int revokeByIdAndUserId(
            @Param("sessionId") UUID sessionId,
            @Param("userId") UUID userId,
            @Param("now") Instant now
    );

    @Modifying
    @Query("""
            UPDATE UserSession s
            SET s.revokedAt = :now
            WHERE s.user.id = :userId
              AND s.revokedAt IS NULL
            """)
    int revokeAllByUserId(@Param("userId") UUID userId, @Param("now") Instant now);

    @Modifying
    @Query("""
            DELETE FROM UserSession s
            WHERE s.expiresAt < :cutoff
               OR (s.revokedAt IS NOT NULL AND s.revokedAt < :cutoff)
            """)
    int deleteExpiredOrRevokedBefore(@Param("cutoff") Instant cutoff);
}
