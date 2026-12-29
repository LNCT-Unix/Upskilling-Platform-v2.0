package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.StudentTrackEnrollment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface StudentTrackEnrollmentRepository extends JpaRepository<StudentTrackEnrollment, UUID> {

    Optional<StudentTrackEnrollment> findByStudentIdAndTrackId(UUID studentId, UUID trackId);

    List<StudentTrackEnrollment> findByStudentIdAndTrackIdIn(UUID studentId, Collection<UUID> trackIds);

    @Query("SELECT e FROM StudentTrackEnrollment e JOIN FETCH e.student " +
           "WHERE e.track.id = :trackId ORDER BY e.enrolledAt DESC")
    List<StudentTrackEnrollment> findByTrackIdWithStudentOrderByEnrolledAtDesc(@Param("trackId") UUID trackId);

    @Query("SELECT e FROM StudentTrackEnrollment e JOIN FETCH e.student " +
           "WHERE e.track.id = :trackId AND e.student.id = :studentId")
    Optional<StudentTrackEnrollment> findByTrackIdAndStudentIdWithStudent(
            @Param("trackId") UUID trackId,
            @Param("studentId") UUID studentId
    );
}
