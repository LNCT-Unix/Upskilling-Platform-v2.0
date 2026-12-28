package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.MentorProfile;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface MentorProfileRepository extends JpaRepository<MentorProfile, UUID> {

    Optional<MentorProfile> findByUserId(UUID userId);

    @Query("SELECT mp FROM MentorProfile mp JOIN FETCH mp.user WHERE mp.mentorKey = :mentorKey")
    Optional<MentorProfile> findByMentorKeyWithUser(@Param("mentorKey") String mentorKey);

    boolean existsByMentorKey(String mentorKey);
}
