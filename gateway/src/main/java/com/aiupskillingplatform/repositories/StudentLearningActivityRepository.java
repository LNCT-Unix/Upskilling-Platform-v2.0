package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.StudentLearningActivity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface StudentLearningActivityRepository extends JpaRepository<StudentLearningActivity, UUID> {

    @Modifying
    @Query(value = "INSERT INTO student_learning_activity (user_id, track_id, skill_id, activity_type, dedupe_key, occurred_at) " +
                   "VALUES (:userId, :trackId, :skillId, :activityType, :dedupeKey, :occurredAt) " +
                   "ON CONFLICT (dedupe_key) DO NOTHING",
           nativeQuery = true)
    void insertIgnoreDuplicate(
            @Param("userId") UUID userId,
            @Param("trackId") UUID trackId,
            @Param("skillId") UUID skillId,
            @Param("activityType") String activityType,
            @Param("dedupeKey") String dedupeKey,
            @Param("occurredAt") Instant occurredAt
    );

    List<StudentLearningActivity> findByUserIdOrderByOccurredAtAsc(UUID userId);

    List<StudentLearningActivity> findByUserIdAndTrackIdOrderByOccurredAtAsc(UUID userId, UUID trackId);

    List<StudentLearningActivity> findByUserIdInAndTrackIdOrderByOccurredAtAsc(
            Collection<UUID> userIds,
            UUID trackId
    );
}
