package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.AssessmentResponse;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AssessmentResponseRepository extends JpaRepository<AssessmentResponse, UUID> {

    List<AssessmentResponse> findByAttemptIdOrderByQuestionOrderAsc(UUID attemptId);

    Optional<AssessmentResponse> findByAttemptIdAndQuestionId(UUID attemptId, UUID questionId);

    long countByAttemptIdAndIsCorrectTrue(UUID attemptId);

    long countByAttemptIdAndIsCorrectFalse(UUID attemptId);

    long countByAttemptId(UUID attemptId);

    @Query("SELECT r.attempt.id AS attemptId, COUNT(r.id) AS correctCount " +
           "FROM AssessmentResponse r " +
           "WHERE r.attempt.id IN :attemptIds AND r.isCorrect = true " +
           "GROUP BY r.attempt.id")
    List<AttemptCorrectCount> countCorrectByAttemptIds(@Param("attemptIds") Collection<UUID> attemptIds);

    interface AttemptCorrectCount {
        UUID getAttemptId();
        long getCorrectCount();
    }
}
