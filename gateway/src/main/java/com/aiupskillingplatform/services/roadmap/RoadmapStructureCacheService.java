package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.roadmap.CategoryDTO;
import com.aiupskillingplatform.dto.roadmap.RoadmapStructureResponseDTO;
import com.aiupskillingplatform.dto.roadmap.StepDTO;
import com.aiupskillingplatform.dto.roadmap.TopicDTO;
import com.aiupskillingplatform.entities.RoadmapCategory;
import com.aiupskillingplatform.entities.RoadmapStep;
import com.aiupskillingplatform.entities.RoadmapTopic;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.Track;
import com.aiupskillingplatform.repositories.RoadmapCategoryRepository;
import com.aiupskillingplatform.repositories.RoadmapStepRepository;
import com.aiupskillingplatform.repositories.RoadmapTopicRepository;
import com.aiupskillingplatform.repositories.TrackRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class RoadmapStructureCacheService {

    public static final String ROADMAP_STRUCTURE_CACHE = "roadmapStructure";

    private final RoadmapCategoryRepository roadmapCategoryRepository;
    private final RoadmapStepRepository stepRepository;
    private final RoadmapTopicRepository topicRepository;
    private final TrackRepository trackRepository;
    private final CacheManager cacheManager;

    @Cacheable(
            cacheNames = ROADMAP_STRUCTURE_CACHE,
            key = "#trackName != null ? #trackName.trim() : ''",
            unless = "#result == null"
    )
    @Transactional(readOnly = true)
    public RoadmapStructureResponseDTO getRoadmapStructure(String trackName) {
        if (trackName == null) {
            throw new EntityNotFoundException("Track not found: null");
        }
        Track track = trackRepository.findBySlugAndActiveTrue(trackName.trim())
                .orElseThrow(() -> new EntityNotFoundException("Track not found: " + trackName));

        List<RoadmapCategory> categories = roadmapCategoryRepository.findByTrackIdOrderByIdAsc(track.getId());
        List<RoadmapStep> steps = stepRepository.findByCategoryTrackIdOrderByIdAsc(track.getId());
        List<RoadmapTopic> topics = topicRepository.findByTrackIdOrderByOrderAsc(track.getId());

        Map<Integer, List<TopicDTO>> topicsByStepId = new HashMap<>();
        for (RoadmapTopic topic : topics) {
            Integer stepId = topic.getStep().getId();
            topicsByStepId.computeIfAbsent(stepId, k -> new ArrayList<>())
                    .add(new TopicDTO(
                            topic.getId(),
                            topic.getName(),
                            topic.getPoints() != null ? new ArrayList<>(topic.getPoints()) : Collections.emptyList()
                    ));
        }

        Map<Integer, List<StepDTO>> stepsByCategoryId = new HashMap<>();
        for (RoadmapStep step : steps) {
            Integer catId = step.getCategory().getId();
            List<TopicDTO> stepTopics = topicsByStepId.getOrDefault(step.getId(), Collections.emptyList());
            Skill linkedSkill = step.getSkill();
            stepsByCategoryId.computeIfAbsent(catId, k -> new ArrayList<>())
                    .add(new StepDTO(
                            step.getId(),
                            step.getTitle(),
                            linkedSkill != null ? linkedSkill.getId() : null,
                            linkedSkill != null ? linkedSkill.getSlug() : null,
                            stepTopics
                    ));
        }

        List<CategoryDTO> categoryDTOs = new ArrayList<>();
        for (RoadmapCategory cat : categories) {
            List<StepDTO> catSteps = stepsByCategoryId.getOrDefault(cat.getId(), Collections.emptyList());
            categoryDTOs.add(new CategoryDTO(
                    cat.getId(),
                    cat.getTitle(),
                    catSteps
            ));
        }

        return new RoadmapStructureResponseDTO(categoryDTOs);
    }

    public void evictRoadmapStructure(String trackName) {
        if (trackName == null) {
            return;
        }
        String normalizedKey = trackName.trim();
        runAfterCommit(() -> {
            try {
                Cache cache = cacheManager != null ? cacheManager.getCache(ROADMAP_STRUCTURE_CACHE) : null;
                if (cache != null) {
                    cache.evictIfPresent(normalizedKey);
                }
            } catch (RuntimeException e) {
                log.warn("Cache EVICT error [{}:{}]: {}", ROADMAP_STRUCTURE_CACHE, normalizedKey, e.getMessage());
            }
        });
    }

    /**
     * Evicts all cached roadmap structures after the current transaction commits.
     */
    public void evictAllRoadmapStructures() {
        runAfterCommit(() -> {
            try {
                Cache cache = cacheManager != null ? cacheManager.getCache(ROADMAP_STRUCTURE_CACHE) : null;
                if (cache != null) {
                    cache.clear();
                }
            } catch (RuntimeException e) {
                log.warn("Cache CLEAR error [{}]: {}", ROADMAP_STRUCTURE_CACHE, e.getMessage());
            }
        });
    }

    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }
}
