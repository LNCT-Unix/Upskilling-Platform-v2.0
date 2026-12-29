package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.SkillResource;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface SkillResourceRepository extends JpaRepository<SkillResource, UUID> {

    List<SkillResource> findBySkillIdOrderByCreatedAtAsc(UUID skillId);

    List<SkillResource> findBySkillIdAndApprovedTrueOrderByCreatedAtAsc(UUID skillId);

    List<SkillResource> findBySkillIdInAndApprovedTrueOrderByCreatedAtAsc(Collection<UUID> skillIds);
}
