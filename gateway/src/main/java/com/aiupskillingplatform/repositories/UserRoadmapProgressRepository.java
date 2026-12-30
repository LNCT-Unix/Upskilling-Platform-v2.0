package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.UserRoadmapProgress;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserRoadmapProgressRepository extends JpaRepository<UserRoadmapProgress, UUID> {

    Optional<UserRoadmapProgress> findByUserIdAndNodeId(UUID userId, UUID nodeId);

    List<UserRoadmapProgress> findByUserId(UUID userId);

    long countByUserIdAndStatus(UUID userId, String status);

    @Query("SELECT COUNT(p) FROM UserRoadmapProgress p " +
           "WHERE p.user.id = :userId AND p.status = :status AND p.node.roadmap.skill.track.id = :trackId")
    long countByUserIdAndTrackIdAndStatus(
            @Param("userId") UUID userId,
            @Param("trackId") UUID trackId,
            @Param("status") String status
    );
}

