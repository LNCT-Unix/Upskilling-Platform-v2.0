package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.MentorAiJob;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MentorAiJobRepository extends JpaRepository<MentorAiJob, UUID> {

    Optional<MentorAiJob> findFirstByTrackIdAndJobTypeOrderByCreatedAtDescIdDesc(UUID trackId, String jobType);

    @Modifying
    @Query("UPDATE MentorAiJob j " +
           "SET j.status = :newStatus, j.draftPayload = :draftPayload, j.errorMessage = :errorMessage, " +
           "    j.completedAt = :completedAt, j.updatedAt = :updatedAt " +
           "WHERE j.id = :jobId AND j.status IN ('QUEUED', 'PROCESSING')")
    int completeIfPending(
            @Param("jobId") UUID jobId,
            @Param("newStatus") String newStatus,
            @Param("draftPayload") String draftPayload,
            @Param("errorMessage") String errorMessage,
            @Param("completedAt") Instant completedAt,
            @Param("updatedAt") Instant updatedAt
    );

    @Modifying
    @Query("UPDATE MentorAiJob j SET j.status = :targetStatus, j.updatedAt = :updatedAt " +
           "WHERE j.id = :jobId AND j.status = 'COMPLETED'")
    int transitionFromCompleted(
            @Param("jobId") UUID jobId,
            @Param("targetStatus") String targetStatus,
            @Param("updatedAt") Instant updatedAt
    );

    @Modifying
    @Query("UPDATE MentorAiJob j " +
           "SET j.status = 'FAILED', j.errorMessage = :errorMessage, " +
           "    j.completedAt = :completedAt, j.updatedAt = :updatedAt " +
           "WHERE j.id = :jobId AND j.status IN ('QUEUED', 'PROCESSING')")
    int failIfPending(
            @Param("jobId") UUID jobId,
            @Param("errorMessage") String errorMessage,
            @Param("completedAt") Instant completedAt,
            @Param("updatedAt") Instant updatedAt
    );
}
