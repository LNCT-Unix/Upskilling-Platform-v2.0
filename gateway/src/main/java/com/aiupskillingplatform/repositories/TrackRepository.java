package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.Track;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface TrackRepository extends JpaRepository<Track, UUID> {


    Optional<Track> findBySlug(String slug);

    Optional<Track> findBySlugAndActiveTrue(String slug);

    List<Track> findByActiveTrue();

    Optional<Track> findByIdAndActiveTrue(UUID id);

    boolean existsBySlug(String slug);

    List<Track> findByMentorIdOrderByNameAsc(UUID mentorId);

    @Query("SELECT DISTINCT t FROM Track t " +
           "JOIN FETCH t.mentor m " +
           "JOIN FETCH m.user " +
           "WHERE m.id IN :mentorIds AND t.active = true AND UPPER(t.status) = 'PUBLISHED' " +
           "ORDER BY t.name ASC")
    List<Track> findPublishedByMentorIdsWithMentor(@Param("mentorIds") Collection<UUID> mentorIds);
}
