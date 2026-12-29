package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.MentorStudentLink;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MentorStudentLinkRepository extends JpaRepository<MentorStudentLink, UUID> {

    boolean existsByMentorIdAndStudentId(UUID mentorId, UUID studentId);

    Optional<MentorStudentLink> findByMentorIdAndStudentId(UUID mentorId, UUID studentId);

    @Query("SELECT l FROM MentorStudentLink l JOIN FETCH l.student WHERE l.mentor.id = :mentorId ORDER BY l.linkedAt DESC")
    List<MentorStudentLink> findByMentorIdWithStudentOrderByLinkedAtDesc(@Param("mentorId") UUID mentorId);

    @Query("SELECT l FROM MentorStudentLink l JOIN FETCH l.student WHERE l.mentor.id = :mentorId AND l.student.id = :studentId")
    Optional<MentorStudentLink> findByMentorIdAndStudentIdWithStudent(
            @Param("mentorId") UUID mentorId,
            @Param("studentId") UUID studentId
    );

    @Query("SELECT l.mentor.id FROM MentorStudentLink l WHERE l.student.id = :studentId AND l.status = :status")
    List<UUID> findMentorIdsByStudentIdAndStatus(@Param("studentId") UUID studentId, @Param("status") String status);
}
