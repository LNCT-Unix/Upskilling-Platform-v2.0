package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.RoadmapUserProgress;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RoadmapUserProgressRepository extends JpaRepository<RoadmapUserProgress, UUID> {

    Optional<RoadmapUserProgress> findByUserIdAndTopicKey(UUID userId, String topicKey);

    @Query("SELECT p.topicKey FROM RoadmapUserProgress p JOIN RoadmapTopic t ON p.topicKey = t.id " +
           "WHERE p.user.id = :userId AND t.step.category.track.id = :trackId ORDER BY p.topicKey ASC")
    List<String> findCompletedTopicKeysByUserIdAndTrackId(@Param("userId") UUID userId, @Param("trackId") UUID trackId);

    void deleteByUserIdAndTopicKey(UUID userId, String topicKey);

    long countByUserId(UUID userId);
}
