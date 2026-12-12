package com.aiupskillingplatform.services.dag;

import com.aiupskillingplatform.dto.dag.SkillDependencyResponseDTO;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.SkillDependency;
import com.aiupskillingplatform.repositories.SkillDependencyRepository;
import com.aiupskillingplatform.repositories.SkillRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional
public class SkillDependencyService {

    private final SkillRepository skillRepository;
    private final SkillDependencyRepository dependencyRepository;
    private final SkillGraphService skillGraphService;
    private final CacheManager cacheManager;

    public SkillDependencyResponseDTO addDependency(UUID prerequisiteSkillId, UUID dependentSkillId) {
        if (prerequisiteSkillId.equals(dependentSkillId)) {
            throw new IllegalArgumentException("A skill cannot depend on itself");
        }

        Skill prerequisite = skillRepository.findByIdAndActiveTrue(prerequisiteSkillId)
                .orElseThrow(() -> new EntityNotFoundException("Prerequisite skill not found or inactive: " + prerequisiteSkillId));

        Skill dependent = skillRepository.findByIdAndActiveTrue(dependentSkillId)
                .orElseThrow(() -> new EntityNotFoundException("Dependent skill not found or inactive: " + dependentSkillId));

        UUID trackId = prerequisite.getTrack().getId();
        if (!trackId.equals(dependent.getTrack().getId())) {
            throw new IllegalArgumentException("Skills must belong to the same track");
        }

        if (dependencyRepository.existsByPrerequisiteSkillIdAndDependentSkillId(prerequisiteSkillId, dependentSkillId)) {
            throw new IllegalStateException("Dependency already exists between these skills");
        }

        if (skillGraphService.hasPath(trackId, dependentSkillId, prerequisiteSkillId)) {
            throw new IllegalArgumentException("Adding this dependency creates a cycle");
        }

        SkillDependency dependency = new SkillDependency();
        dependency.setPrerequisiteSkill(prerequisite);
        dependency.setDependentSkill(dependent);

        SkillDependency saved = dependencyRepository.save(dependency);
        evictTrackCache(trackId);

        return new SkillDependencyResponseDTO(
                saved.getId(),
                prerequisite.getId(),
                prerequisite.getName(),
                dependent.getId(),
                dependent.getName()
        );
    }

    public void removeDependency(UUID dependencyId) {
        SkillDependency dependency = dependencyRepository.findById(dependencyId)
                .orElseThrow(() -> new EntityNotFoundException("Skill dependency not found: " + dependencyId));
        UUID trackId = dependency.getPrerequisiteSkill().getTrack().getId();
        dependencyRepository.delete(dependency);
        evictTrackCache(trackId);
    }

    private void evictTrackCache(UUID trackId) {
        Runnable evict = () -> {
            try {
                Cache cache = cacheManager != null ? cacheManager.getCache("staticSkillGraph") : null;
                if (cache != null) cache.evictIfPresent(trackId);
            } catch (RuntimeException e) {
                log.warn("Cache EVICT error [{}]: {}", trackId, e.getMessage());
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { evict.run(); }
            });
        } else {
            evict.run();
        }
    }
}
