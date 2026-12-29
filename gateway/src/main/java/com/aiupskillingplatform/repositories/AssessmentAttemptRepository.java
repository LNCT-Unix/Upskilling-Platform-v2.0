package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.AssessmentAttempt;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AssessmentAttemptRepository extends JpaRepository<AssessmentAttempt, UUID> {

    Optional<AssessmentAttempt> findTopByUserIdAndStatusOrderByStartedAtDesc(UUID userId, String status);

    Optional<AssessmentAttempt> findTopByUserIdAndTrackSlugAndStatusOrderByStartedAtDesc(UUID userId, String trackSlug, String status);

    Optional<AssessmentAttempt> findTopByUserIdAndTrackIdOrderByStartedAtDesc(UUID userId, UUID trackId);

    Optional<AssessmentAttempt> findTopByUserIdAndTrackIdAndStatusOrderByStartedAtDesc(UUID userId, UUID trackId, String status);

    Optional<AssessmentAttempt> findTopByUserIdAndTrackSlugOrderByStartedAtDesc(UUID userId, String trackSlug);

    Optional<AssessmentAttempt> findTopByUserIdOrderByStartedAtDesc(UUID userId);

    List<AssessmentAttempt> findByUserIdOrderByStartedAtDesc(UUID userId);

    Optional<AssessmentAttempt> findByIdAndUserId(UUID id, UUID userId);

    @Query("SELECT a FROM AssessmentAttempt a JOIN FETCH a.track " +
           "WHERE a.user.id = :userId ORDER BY a.startedAt DESC")
    List<AssessmentAttempt> findByUserIdWithTrackOrderByStartedAtDesc(@Param("userId") UUID userId);

    @Query("SELECT a FROM AssessmentAttempt a " +
           "WHERE a.user.id IN :userIds AND a.status = :status " +
           "ORDER BY a.completedAt DESC, a.startedAt DESC")
    List<AssessmentAttempt> findByUserIdInAndStatusOrderByCompletedAtDescStartedAtDesc(
            @Param("userIds") Collection<UUID> userIds,
            @Param("status") String status
    );
}
