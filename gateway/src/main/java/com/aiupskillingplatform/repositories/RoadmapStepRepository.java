package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.RoadmapStep;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface RoadmapStepRepository extends JpaRepository<RoadmapStep, Integer> {

    List<RoadmapStep> findByCategoryIdOrderByOrderAsc(Integer categoryId);

    @EntityGraph(attributePaths = "skill")
    List<RoadmapStep> findByCategoryTrackIdOrderByIdAsc(UUID trackId);

    @Query("SELECT s FROM RoadmapStep s JOIN FETCH s.category WHERE s.skill.id IN :skillIds")
    List<RoadmapStep> findBySkillIdInWithCategory(@Param("skillIds") Collection<UUID> skillIds);

    List<RoadmapStep> findAllByOrderByIdAsc();

    java.util.Optional<RoadmapStep> findFirstByTitleIgnoreCase(String title);
}
