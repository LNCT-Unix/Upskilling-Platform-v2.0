package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.RoadmapStep;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface RoadmapStepRepository extends JpaRepository<RoadmapStep, Integer> {

    List<RoadmapStep> findByCategoryIdOrderByOrderAsc(Integer categoryId);

    List<RoadmapStep> findByCategoryTrackIdOrderByIdAsc(UUID trackId);

    List<RoadmapStep> findAllByOrderByIdAsc();

    java.util.Optional<RoadmapStep> findFirstByTitleIgnoreCase(String title);
}
