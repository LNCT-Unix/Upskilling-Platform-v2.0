package com.aiupskillingplatform.services.dag;

import com.aiupskillingplatform.dto.dag.SkillGraphEdgeDTO;
import com.aiupskillingplatform.dto.dag.SkillGraphNodeDTO;
import com.aiupskillingplatform.dto.dag.SkillGraphResponseDTO;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.repositories.*;

import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;

import org.springframework.http.HttpStatus;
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
    private final MentorStudentLinkRepository mentorStudentLinkRepository;
    private final StudentTrackEnrollmentRepository enrollmentRepository;
    private final SkillGraphCacheService graphCache;

    // Static graph (public for global tracks; restricted to owner mentor or connected students for mentor tracks)
    public SkillGraphResponseDTO getSkillGraph(UUID trackId) {
        return getSkillGraph(trackId, null);
    }

    public SkillGraphResponseDTO getSkillGraph(UUID trackId, Authentication authentication) {

        validateTrackAccess(trackId, authentication);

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

        User user = resolveAuthenticatedUser(authentication);
        validateTrackAccess(trackId, user);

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

        Map<UUID, List<UUID>> prereqsBySkill = SkillGraphCacheService.buildPrerequisitesMap(edges);

        // Overlay per-user mastery & read-time DAG unlock status (never cached, never mutates DB)
        List<SkillGraphNodeDTO> nodes = new ArrayList<>(staticNodes.size());
        for (SkillGraphNodeDTO node : staticNodes) {
            UserSkillMastery mastery = masteryMap.get(node.id());
            String status = SkillGraphCacheService.resolveEffectiveStatus(node.id(), masteryMap, prereqsBySkill);
            Double masteryScore = mastery != null && mastery.getMasteryScore() != null ? mastery.getMasteryScore() : 0.0;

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

    private User resolveAuthenticatedUser(Authentication authentication) {
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
    }

    private void validateTrackAccess(UUID trackId, Authentication authentication) {
        Track track = trackRepository.findById(trackId)
                .orElseThrow(() -> new EntityNotFoundException("Track not found: " + trackId));

        if (track.getMentor() == null) {
            if (!track.isActive() || !Track.STATUS_PUBLISHED.equalsIgnoreCase(track.getStatus())) {
                throw new EntityNotFoundException("Track is inactive: " + trackId);
            }
            return;
        }

        User user = resolveAuthenticatedUser(authentication);
        validateMentorTrackAccess(track, user);
    }

    private void validateTrackAccess(UUID trackId, User user) {
        Track track = trackRepository.findById(trackId)
                .orElseThrow(() -> new EntityNotFoundException("Track not found: " + trackId));

        if (track.getMentor() == null) {
            if (!track.isActive() || !Track.STATUS_PUBLISHED.equalsIgnoreCase(track.getStatus())) {
                throw new EntityNotFoundException("Track is inactive: " + trackId);
            }
            return;
        }

        validateMentorTrackAccess(track, user);
    }

    private void validateMentorTrackAccess(Track track, User user) {
        boolean isOwner = track.getMentor().getUser() != null
                && track.getMentor().getUser().getId().equals(user.getId());
        if (isOwner) {
            return;
        }

        if (!track.isActive() || !Track.STATUS_PUBLISHED.equalsIgnoreCase(track.getStatus())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Track is not published");
        }

        boolean linked = mentorStudentLinkRepository
                .findByMentorIdAndStudentId(track.getMentor().getId(), user.getId())
                .map(link -> MentorStudentLink.STATUS_ACTIVE.equalsIgnoreCase(link.getStatus()))
                .orElse(false);

        if (!linked) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You must be actively connected to this mentor to access this track"
            );
        }

        boolean enrolled = enrollmentRepository
                .findByStudentIdAndTrackId(user.getId(), track.getId())
                .map(e -> StudentTrackEnrollment.STATUS_ACTIVE.equalsIgnoreCase(e.getStatus()))
                .orElse(false);

        if (!enrolled) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You must be actively enrolled in this track to access this track"
            );
        }
    }
}