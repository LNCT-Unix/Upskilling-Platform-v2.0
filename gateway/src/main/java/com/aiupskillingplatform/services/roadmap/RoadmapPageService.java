package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.roadmap.*;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.repositories.*;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class RoadmapPageService {

    private final RoadmapCategoryRepository roadmapCategoryRepository;
    private final RoadmapStepRepository stepRepository;
    private final RoadmapTopicRepository topicRepository;
    private final RoadmapResourceRepository resourceRepository;
    private final RoadmapUserProgressRepository userProgressRepository;
    private final TrackRepository trackRepository;

    @Transactional(readOnly = true) //improves performance cause persistanceContext has lower load
    public RoadmapStructureResponseDTO getRoadmapStructure(String trackSlug) {
        Track track = resolveActiveTrack(trackSlug);
        List<RoadmapCategory> categories = roadmapCategoryRepository.findByTrackIdOrderByIdAsc(track.getId());
        List<RoadmapStep> steps = stepRepository.findByCategoryTrackIdOrderByIdAsc(track.getId());
        List<RoadmapTopic> topics = topicRepository.findByTrackIdOrderByOrderAsc(track.getId());

        // Group topics by step_id
        Map<Integer, List<TopicDTO>> topicsByStepId = new HashMap<>();
        for (RoadmapTopic topic : topics) {
            Integer stepId = topic.getStep().getId();
            if (!topicsByStepId.containsKey(stepId)) {
                topicsByStepId.put(stepId, new ArrayList<>());
            }
            topicsByStepId.get(stepId).add(new TopicDTO(
                    topic.getId(),
                    topic.getName(),
                    topic.getPoints()
            ));
        }

        // Group steps by category_id
        Map<Integer, List<StepDTO>> stepsByCategoryId = new HashMap<>();
        for (RoadmapStep step : steps) {
            Integer catId = step.getCategory().getId();
            List<TopicDTO> stepTopics = topicsByStepId.getOrDefault(step.getId(), Collections.emptyList());
            if (!stepsByCategoryId.containsKey(catId)) {
                stepsByCategoryId.put(catId, new ArrayList<>());
            }
            stepsByCategoryId.get(catId).add(new StepDTO(
                    step.getId(),
                    step.getTitle(),
                    stepTopics
            ));
        }
        //Add all categories to a list of CategoryDTO :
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

    @Transactional(readOnly = true)
    public UserProgressResponseDTO getUserProgress(UUID userId, String trackSlug) {
        Track track = resolveActiveTrack(trackSlug);
        return new UserProgressResponseDTO(
                userProgressRepository.findCompletedTopicKeysByUserIdAndTrackId(userId, track.getId())
        );
    }

    @Transactional
    public UserProgressResponseDTO updateProgress(User user, String trackSlug, String topicKey, boolean done) {
        Track track = resolveActiveTrack(trackSlug);
        if (!topicRepository.existsByIdAndStepCategoryTrackId(topicKey, track.getId())) {
            throw new EntityNotFoundException("Topic not found in track " + track.getSlug() + ": " + topicKey);
        }

        if (done) {
            Optional<RoadmapUserProgress> existing = userProgressRepository.findByUserIdAndTopicKey(user.getId(), topicKey);
            if (existing.isEmpty()) {
                RoadmapUserProgress progress = new RoadmapUserProgress();
                progress.setUser(user);
                progress.setTopicKey(topicKey);
                progress.setCompletedAt(Instant.now());
                userProgressRepository.save(progress);
            }
        } else {
            userProgressRepository.deleteByUserIdAndTopicKey(user.getId(), topicKey);
        }

        return new UserProgressResponseDTO(
                userProgressRepository.findCompletedTopicKeysByUserIdAndTrackId(user.getId(), track.getId())
        );
    }

    @Transactional(readOnly = true)
    public List<TopicResourceResponseDTO> getTopicResources(String topicKey, String type, String trackSlug) {
        if (trackSlug != null && !trackSlug.isBlank()) {
            Track track = resolveActiveTrack(trackSlug);
            if (!topicRepository.existsByIdAndStepCategoryTrackId(topicKey, track.getId())) {
                throw new EntityNotFoundException("Topic not found in track " + track.getSlug() + ": " + topicKey);
            }
        } else if (!topicRepository.existsById(topicKey)) {
            throw new EntityNotFoundException("Topic not found: " + topicKey);
        }

        List<RoadmapResource> resources = (type == null || type.isBlank() || "all".equalsIgnoreCase(type.trim()))
                ? resourceRepository.findByTopicId(topicKey)
                : resourceRepository.findByTopicIdAndTypeIgnoreCase(topicKey, type.trim());

        List<TopicResourceResponseDTO> dtos = new ArrayList<>(resources.size());
        for (RoadmapResource res : resources) {
            dtos.add(new TopicResourceResponseDTO(res.getTitle(), res.getUrl()));
        }
        return dtos;
    }

    private Track resolveActiveTrack(String trackSlug) {
        if (trackSlug == null || trackSlug.isBlank()) {
            throw new IllegalArgumentException("Track slug is required");
        }
        return trackRepository.findBySlugAndActiveTrue(trackSlug.trim())
                .orElseThrow(() -> new EntityNotFoundException("Track not found: " + trackSlug));
    }
}
