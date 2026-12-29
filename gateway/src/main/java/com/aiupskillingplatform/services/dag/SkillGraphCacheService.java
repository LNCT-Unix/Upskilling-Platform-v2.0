package com.aiupskillingplatform.services.dag;

import com.aiupskillingplatform.dto.dag.SkillGraphEdgeDTO;
import com.aiupskillingplatform.dto.dag.SkillGraphNodeDTO;
import com.aiupskillingplatform.entities.RoadmapStep;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.SkillDependency;
import com.aiupskillingplatform.repositories.RoadmapStepRepository;
import com.aiupskillingplatform.repositories.SkillDependencyRepository;
import com.aiupskillingplatform.repositories.SkillRepository;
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
@Transactional(readOnly = true)
public class SkillGraphCacheService {

    public static final String STATIC_SKILL_GRAPH_CACHE = "staticSkillGraph";
    public static final String TOPO_CACHE = "skillGraphTopo";
    public static final String EDGES_CACHE = "skillGraphEdges";

    /** Every cache that holds data derived from a track's skills or dependencies. */
    public static final List<String> TRACK_GRAPH_CACHES =
            List.of(STATIC_SKILL_GRAPH_CACHE, TOPO_CACHE, EDGES_CACHE);

    private final SkillRepository skillRepository;
    private final SkillDependencyRepository dependencyRepository;
    private final RoadmapStepRepository roadmapStepRepository;
    private final CacheManager cacheManager;

    /** Active skills of the track in topological order, as user-independent node DTOs. */
    @Cacheable(value = TOPO_CACHE, key = "#trackId", unless = "#result == null")
    public List<SkillGraphNodeDTO> getTopologicalNodes(UUID trackId) {
        List<Skill> ordered = computeTopologicalOrder(trackId);
        return new ArrayList<>(buildStaticNodes(ordered));
    }

    /** Active dependency edges of the track. */
    @Cacheable(value = EDGES_CACHE, key = "#trackId", unless = "#result == null")
    public List<SkillGraphEdgeDTO> getEdges(UUID trackId) {
        List<SkillDependency> dependencies = dependencyRepository.findByTrackId(trackId);
        List<SkillGraphEdgeDTO> edges = new ArrayList<>();

        for (SkillDependency dependency : dependencies) {
            if (dependency.getPrerequisiteSkill().isActive()
                    && dependency.getDependentSkill().isActive()) {
                edges.add(new SkillGraphEdgeDTO(
                        dependency.getPrerequisiteSkill().getId(),
                        dependency.getDependentSkill().getId()
                ));
            }
        }
        return edges;
    }

    public static Map<UUID, List<UUID>> buildPrerequisitesMap(List<SkillGraphEdgeDTO> edges) {
        Map<UUID, List<UUID>> prereqsBySkill = new HashMap<>();
        if (edges == null) {
            return prereqsBySkill;
        }
        for (SkillGraphEdgeDTO edge : edges) {
            prereqsBySkill
                    .computeIfAbsent(edge.dependentSkillId(), k -> new ArrayList<>())
                    .add(edge.prerequisiteSkillId());
        }
        return prereqsBySkill;
    }

    public static String resolveEffectiveStatus(
            UUID skillId,
            Map<UUID, com.aiupskillingplatform.entities.UserSkillMastery> masteryMap,
            Map<UUID, List<UUID>> prereqsBySkill
    ) {
        com.aiupskillingplatform.entities.UserSkillMastery mastery = masteryMap.get(skillId);
        if (mastery != null && mastery.getStatus() != null) {
            String stored = mastery.getStatus().trim().toUpperCase(Locale.ROOT);
            if ("MASTERED".equals(stored) || "UNLOCKED".equals(stored)) {
                return mastery.getStatus();
            }
        }

        List<UUID> prereqs = prereqsBySkill.get(skillId);
        if (prereqs == null || prereqs.isEmpty()) {
            return "UNLOCKED";
        }

        for (UUID prereqId : prereqs) {
            com.aiupskillingplatform.entities.UserSkillMastery prereqMastery = masteryMap.get(prereqId);
            if (prereqMastery == null || prereqMastery.getStatus() == null
                    || !"MASTERED".equalsIgnoreCase(prereqMastery.getStatus().trim())) {
                return "LOCKED";
            }
        }
        return "UNLOCKED";
    }

    public void evictTrack(UUID trackId) {
        Runnable evict = () -> {
            for (String name : TRACK_GRAPH_CACHES) {
                try {
                    Cache cache = cacheManager != null ? cacheManager.getCache(name) : null;
                    if (cache != null) cache.evictIfPresent(trackId);
                } catch (RuntimeException e) {
                    log.warn("Cache EVICT error [{}:{}]: {}", name, trackId, e.getMessage());
                }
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

    private List<SkillGraphNodeDTO> buildStaticNodes(List<Skill> skills) {
        Map<UUID, RoadmapStep> stepBySkillId = loadRoadmapStepsBySkillId(skills);
        List<SkillGraphNodeDTO> nodes = new ArrayList<>(skills.size());

        for (Skill skill : skills) {
            String categoryName = skill.getCategory() != null ? skill.getCategory().getName() : null;

            RoadmapStep linkedStep = stepBySkillId.get(skill.getId());
            Integer roadmapCategoryId = linkedStep != null && linkedStep.getCategory() != null
                    ? linkedStep.getCategory().getId()
                    : null;
            Integer roadmapStepId = linkedStep != null ? linkedStep.getId() : null;

            nodes.add(new SkillGraphNodeDTO(
                    skill.getId(),
                    skill.getName(),
                    skill.getSlug(),
                    skill.getDifficultyLevel(),
                    skill.getSortOrder(),
                    categoryName,
                    null,
                    null,
                    roadmapCategoryId,
                    roadmapStepId
            ));
        }
        return nodes;
    }

    private Map<UUID, RoadmapStep> loadRoadmapStepsBySkillId(List<Skill> skills) {
        if (skills.isEmpty()) {
            return Collections.emptyMap();
        }
        List<UUID> skillIds = skills.stream().map(Skill::getId).toList();
        Map<UUID, RoadmapStep> bySkillId = new HashMap<>();
        for (RoadmapStep step : roadmapStepRepository.findBySkillIdInWithCategory(skillIds)) {
            if (step.getSkill() != null) {
                bySkillId.putIfAbsent(step.getSkill().getId(), step);
            }
        }
        return bySkillId;
    }

    // Topological sorting using Kahn's algorithm
    private List<Skill> computeTopologicalOrder(UUID trackId) {
        List<Skill> skills =
                skillRepository.findByTrackIdAndActiveTrueOrderBySortOrderAsc(trackId);

        if (skills.isEmpty()) {
            return Collections.emptyList();
        }

        List<SkillDependency> dependencies = dependencyRepository.findByTrackId(trackId);

        Map<UUID, Skill> skillMap = new HashMap<>();
        Map<UUID, Integer> inDegree = new HashMap<>();
        Map<UUID, List<UUID>> adjacencyList = new HashMap<>();

        for (Skill skill : skills) {
            UUID id = skill.getId();
            skillMap.put(id, skill);
            inDegree.put(id, 0);
            adjacencyList.put(id, new ArrayList<>());
        }

        for (SkillDependency dependency : dependencies) {
            UUID prereqId = dependency.getPrerequisiteSkill().getId();
            UUID dependentId = dependency.getDependentSkill().getId();

            if (skillMap.containsKey(prereqId) && skillMap.containsKey(dependentId)) {
                adjacencyList.get(prereqId).add(dependentId);
                inDegree.put(dependentId, inDegree.get(dependentId) + 1);
            }
        }

        PriorityQueue<Skill> queue = new PriorityQueue<>(
                Comparator.comparing(
                        Skill::getSortOrder,
                        Comparator.nullsLast(Integer::compareTo)
                ).thenComparing(Skill::getName)
        );

        for (Skill skill : skills) {
            if (inDegree.get(skill.getId()) == 0) {
                queue.add(skill);
            }
        }

        List<Skill> ordered = new ArrayList<>();

        while (!queue.isEmpty()) {
            Skill current = queue.poll();
            ordered.add(current);

            for (UUID dependentId : adjacencyList.get(current.getId())) {
                int updatedDegree = inDegree.get(dependentId) - 1;
                inDegree.put(dependentId, updatedDegree);

                if (updatedDegree == 0) {
                    queue.add(skillMap.get(dependentId));
                }
            }
        }

        if (ordered.size() != skills.size()) {
            throw new IllegalStateException("Cycle detected in track graph");
        }

        return ordered;
    }
}