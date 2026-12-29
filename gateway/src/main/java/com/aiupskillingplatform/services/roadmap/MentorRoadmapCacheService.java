package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.dag.SkillGraphEdgeDTO;
import com.aiupskillingplatform.dto.dag.SkillGraphNodeDTO;
import com.aiupskillingplatform.dto.roadmap.MentorRoadmapCategoryDTO;
import com.aiupskillingplatform.dto.roadmap.MentorRoadmapPrerequisiteDTO;
import com.aiupskillingplatform.dto.roadmap.MentorRoadmapResponseDTO;
import com.aiupskillingplatform.dto.roadmap.MentorRoadmapSkillDTO;
import com.aiupskillingplatform.dto.roadmap.TopicResourceResponseDTO;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.SkillCategory;
import com.aiupskillingplatform.entities.SkillResource;
import com.aiupskillingplatform.entities.Track;
import com.aiupskillingplatform.repositories.SkillRepository;
import com.aiupskillingplatform.repositories.SkillResourceRepository;
import com.aiupskillingplatform.repositories.TrackRepository;
import com.aiupskillingplatform.services.dag.SkillGraphCacheService;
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
public class MentorRoadmapCacheService {

    public static final String MENTOR_ROADMAP_CACHE = "mentorRoadmapStructure";

    private final TrackRepository trackRepository;
    private final SkillRepository skillRepository;
    private final SkillResourceRepository skillResourceRepository;
    private final SkillGraphCacheService skillGraphCacheService;
    private final CacheManager cacheManager;

    @Cacheable(value = MENTOR_ROADMAP_CACHE, key = "#trackId", unless = "#result == null")
    @Transactional(readOnly = true)
    public MentorRoadmapResponseDTO getStaticMentorRoadmap(UUID trackId) {
        Track track = trackRepository.findById(trackId)
                .orElseThrow(() -> new EntityNotFoundException("Track not found: " + trackId));

        List<SkillGraphNodeDTO> topoNodes = skillGraphCacheService.getTopologicalNodes(trackId);
        List<SkillGraphEdgeDTO> edges = skillGraphCacheService.getEdges(trackId);

        Map<UUID, Skill> skillById = new HashMap<>();
        for (Skill skill : skillRepository.findByTrackIdAndActiveTrueOrderBySortOrderAsc(trackId)) {
            skillById.put(skill.getId(), skill);
        }

        Map<UUID, List<MentorRoadmapPrerequisiteDTO>> prereqsBySkillId = new HashMap<>();
        for (SkillGraphEdgeDTO edge : edges) {
            Skill prereq = skillById.get(edge.prerequisiteSkillId());
            if (prereq != null) {
                prereqsBySkillId
                        .computeIfAbsent(edge.dependentSkillId(), k -> new ArrayList<>())
                        .add(new MentorRoadmapPrerequisiteDTO(prereq.getId(), prereq.getName(), prereq.getSlug()));
            }
        }

        Map<UUID, List<TopicResourceResponseDTO>> resourcesBySkillId = new HashMap<>();
        if (!skillById.isEmpty()) {
            for (SkillResource resource : skillResourceRepository.findBySkillIdInAndApprovedTrueOrderByCreatedAtAsc(skillById.keySet())) {
                resourcesBySkillId
                        .computeIfAbsent(resource.getSkill().getId(), k -> new ArrayList<>())
                        .add(new TopicResourceResponseDTO(resource.getTitle(), resource.getUrl()));
            }
        }

        Map<UUID, SkillCategory> categoryMeta = new LinkedHashMap<>();
        Map<UUID, List<MentorRoadmapSkillDTO>> skillsByCategoryId = new LinkedHashMap<>();

        for (SkillGraphNodeDTO node : topoNodes) {
            Skill skill = skillById.get(node.id());
            if (skill == null || skill.getCategory() == null) {
                continue;
            }
            SkillCategory category = skill.getCategory();
            categoryMeta.putIfAbsent(category.getId(), category);

            List<MentorRoadmapPrerequisiteDTO> prereqs =
                    prereqsBySkillId.getOrDefault(skill.getId(), List.of());
            List<TopicResourceResponseDTO> resources =
                    resourcesBySkillId.getOrDefault(skill.getId(), List.of());

            MentorRoadmapSkillDTO skillDTO = new MentorRoadmapSkillDTO(
                    skill.getId(),
                    skill.getName(),
                    skill.getSlug(),
                    skill.getDescription(),
                    skill.getDifficultyLevel(),
                    skill.getSortOrder(),
                    new ArrayList<>(prereqs),
                    new ArrayList<>(resources),
                    null,
                    null
            );

            skillsByCategoryId
                    .computeIfAbsent(category.getId(), k -> new ArrayList<>())
                    .add(skillDTO);
        }

        List<SkillCategory> sortedCategories = new ArrayList<>(categoryMeta.values());
        sortedCategories.sort(
                Comparator.comparing(SkillCategory::getSortOrder, Comparator.nullsLast(Integer::compareTo))
                        .thenComparing(SkillCategory::getName)
        );

        List<MentorRoadmapCategoryDTO> categoryDTOs = new ArrayList<>(sortedCategories.size());
        for (SkillCategory category : sortedCategories) {
            categoryDTOs.add(new MentorRoadmapCategoryDTO(
                    category.getId(),
                    category.getName(),
                    category.getSlug(),
                    category.getSortOrder(),
                    skillsByCategoryId.getOrDefault(category.getId(), List.of())
            ));
        }

        return new MentorRoadmapResponseDTO(
                track.getId(),
                track.getName(),
                track.getSlug(),
                track.getDescription(),
                track.getMentor() != null ? track.getMentor().getId() : null,
                track.getStatus(),
                categoryDTOs
        );
    }

    public void evictTrack(UUID trackId) {
        if (trackId == null) {
            return;
        }
        Runnable evict = () -> {
            try {
                Cache cache = cacheManager != null ? cacheManager.getCache(MENTOR_ROADMAP_CACHE) : null;
                if (cache != null) {
                    cache.evictIfPresent(trackId);
                }
            } catch (RuntimeException e) {
                log.warn("Cache EVICT error [{}:{}]: {}", MENTOR_ROADMAP_CACHE, trackId, e.getMessage());
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    evict.run();
                }
            });
        } else {
            evict.run();
        }
    }
}
