package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.RoadmapTopic;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface RoadmapTopicRepository extends JpaRepository<RoadmapTopic, String> {

    List<RoadmapTopic> findByStepIdOrderByOrderAsc(Integer stepId);

    @Query("SELECT t FROM RoadmapTopic t WHERE t.step.category.track.id = :trackId ORDER BY t.order ASC")
    List<RoadmapTopic> findByTrackIdOrderByOrderAsc(@Param("trackId") UUID trackId);

    List<RoadmapTopic> findAllByOrderByOrderAsc();

    boolean existsById(String id);

    boolean existsByIdAndStepCategoryTrackId(String id, UUID trackId);
}
