package com.aiupskillingplatform.services.dag;

import com.aiupskillingplatform.dto.dag.SkillGraphEdgeDTO;
import com.aiupskillingplatform.dto.dag.SkillGraphNodeDTO;
import com.aiupskillingplatform.dto.dag.SkillGraphResponseDTO;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.repositories.*;

import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;

import org.springframework.http.HttpStatus;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class SkillGraphService {

    private final SkillRepository skillRepository;
    private final SkillDependencyRepository dependencyRepository;
    private final TrackRepository trackRepository;
    private final UserRepository userRepository;
    private final UserSkillMasteryRepository masteryRepository;
    private final SkillGraphCacheService graphCache;

    // Static graph for public endpoint
    @Cacheable(value = SkillGraphCacheService.STATIC_SKILL_GRAPH_CACHE, key = "#trackId", unless = "#result == null")
    public SkillGraphResponseDTO getSkillGraph(UUID trackId) {

        validateTrack(trackId);

        return new SkillGraphResponseDTO(
                trackId,
                graphCache.getTopologicalNodes(trackId),
                graphCache.getEdges(trackId)
        );
    }

    // Personalized graph for authenticated user
    public SkillGraphResponseDTO getPersonalizedSkillGraph(
            UUID trackId,
            Authentication authentication
    ) {

        validateTrack(trackId);

        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {

            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Authentication required"
            );
        }

        // Resolve currently logged-in user
        User user = userRepository.findByEmail(authentication.getName())
                .orElseThrow(() ->
                        new ResponseStatusException(
                                HttpStatus.UNAUTHORIZED,
                                "User not found"
                        )
                );

        // Static, cached parts: topological node order and edges
        List<SkillGraphNodeDTO> staticNodes = graphCache.getTopologicalNodes(trackId);
        List<SkillGraphEdgeDTO> edges = graphCache.getEdges(trackId);

        // Fetch all mastery records for this user and track
        List<UserSkillMastery> masteryRecords =
                masteryRepository.findByUserIdAndTrackId(
                        user.getId(),
                        trackId
                );

        // Create lookup map for fast matching
        Map<UUID, UserSkillMastery> masteryMap = new HashMap<>();

        for (UserSkillMastery mastery : masteryRecords) {
            masteryMap.put(
                    mastery.getSkill().getId(),
                    mastery
            );
        }

        // Overlay per-user mastery (never cached) on the cached static nodes
        List<SkillGraphNodeDTO> nodes = new ArrayList<>(staticNodes.size());
        for (SkillGraphNodeDTO node : staticNodes) {
            UserSkillMastery mastery = masteryMap.get(node.id());
            String status = mastery != null && mastery.getStatus() != null
                    ? mastery.getStatus()
                    : "LOCKED";
            Double masteryScore = mastery != null ? mastery.getMasteryScore() : 0.0;

            nodes.add(new SkillGraphNodeDTO(
                    node.id(),
                    node.name(),
                    node.slug(),
                    node.difficultyLevel(),
                    node.sortOrder(),
                    node.categoryName(),
                    status,
                    masteryScore,
                    node.roadmapCategoryId(),
                    node.roadmapStepId()
            ));
        }

        return new SkillGraphResponseDTO(trackId, nodes, edges);
    }

    // Existing path-checking functionality
    public boolean hasPath(
            UUID trackId,
            UUID startSkillId,
            UUID targetSkillId
    ) {

        List<SkillDependency> dependencies =
                dependencyRepository.findByTrackId(trackId);

        Map<UUID, List<UUID>> adjacencyList = new HashMap<>();

        for (SkillDependency dependency : dependencies) {

            UUID prereqId =
                    dependency.getPrerequisiteSkill().getId();

            UUID dependentId =
                    dependency.getDependentSkill().getId();

            adjacencyList.computeIfAbsent(
                    prereqId,
                    k -> new ArrayList<>()
            ).add(dependentId);
        }

        Queue<UUID> queue = new ArrayDeque<>();
        Set<UUID> visited = new HashSet<>();

        queue.add(startSkillId);
        visited.add(startSkillId);

        while (!queue.isEmpty()) {

            UUID current = queue.poll();

            if (current.equals(targetSkillId)) {
                return true;
            }

            List<UUID> neighbors = adjacencyList.get(current);

            if (neighbors != null) {

                for (UUID neighbor : neighbors) {

                    if (visited.add(neighbor)) {
                        queue.add(neighbor);
                    }
                }
            }
        }

        return false;
    }

    private void validateTrack(UUID trackId) {

        if (!trackRepository.existsById(trackId)) {
            throw new EntityNotFoundException(
                    "Track not found: " + trackId
            );
        }

        trackRepository.findByIdAndActiveTrue(trackId)
                .orElseThrow(() ->
                        new EntityNotFoundException(
                                "Track is inactive: " + trackId
                        )
                );
    }
}