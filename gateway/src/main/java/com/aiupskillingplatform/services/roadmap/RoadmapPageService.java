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
    private final UserSkillMasteryRepository masteryRepository;
    private final CodingQuestionRepository codingQuestionRepository;

    @Transactional(readOnly = true) //improves performance cause persistanceContext has lower load
    public RoadmapStructureResponseDTO getRoadmapStructure(String trackName) {
        Track track = resolveSkill(trackName);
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
            Skill linkedSkill = step.getSkill();
            stepsByCategoryId.get(catId).add(new StepDTO(
                    step.getId(),
                    step.getTitle(),
                    linkedSkill != null ? linkedSkill.getId() : null,
                    linkedSkill != null ? linkedSkill.getSlug() : null,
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
        //Using a record so no constructor required
        return new RoadmapStructureResponseDTO(categoryDTOs);
    }

    @Transactional(readOnly = true)
    public UserProgressResponseDTO getUserProgress(UUID userId, String trackName) {
        Track track = resolveSkill(trackName);
        return buildProgressResponse(userId, track.getId());
    }

    @Transactional
    public UserProgressResponseDTO updateProgress(User user, String trackName, String topicKey, boolean done) {
        Track track = resolveSkill(trackName);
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

        return buildProgressResponse(user.getId(), track.getId());
    }

    private UserProgressResponseDTO buildProgressResponse(UUID userId, UUID trackId) {
        List<String> completed = userProgressRepository.findCompletedTopicKeysByUserIdAndTrackId(userId, trackId);
        Map<UUID, String> skillStatuses = new LinkedHashMap<>();
        for (UserSkillMastery mastery : masteryRepository.findByUserIdAndTrackId(userId, trackId)) {
            if (mastery.getSkill() != null) {
                skillStatuses.put(
                        mastery.getSkill().getId(),
                        mastery.getStatus() != null ? mastery.getStatus() : "LOCKED"
                );
            }
        }
        return new UserProgressResponseDTO(completed, skillStatuses);
    }

    @Transactional(readOnly = true)
    public List<TopicResourceResponseDTO> getTopicResources(String topicKey, String type, String trackName) {
        if (trackName != null && !trackName.isBlank()) {
            Track track = resolveSkill(trackName);
            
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

    @Transactional(readOnly = true)
    public List<TopicQuestionResponseDTO> getTopicQuestions(String trackName) {
        List<RoadmapTopic> topics;
        if (trackName != null && !trackName.isBlank()) {
            Track track = resolveSkill(trackName);
            topics = topicRepository.findByTrackIdOrderByOrderAsc(track.getId());
        } else {
            topics = topicRepository.findAllByOrderByOrderAsc();
        }

        if (topics.isEmpty()) {
            return Collections.emptyList();
        }

        List<String> topicIds = topics.stream().map(RoadmapTopic::getId).toList();
        List<TopicQuestionResponseDTO> allMatches = codingQuestionRepository.findTopicQuestionsByTopicIdIn(topicIds);

        Map<String, TopicQuestionResponseDTO> firstByTopic = new HashMap<>();
        for (TopicQuestionResponseDTO dto : allMatches) {
            firstByTopic.putIfAbsent(dto.topicId(), dto);
        }

        List<TopicQuestionResponseDTO> result = new ArrayList<>(firstByTopic.size());
        for (RoadmapTopic topic : topics) {
            TopicQuestionResponseDTO dto = firstByTopic.get(topic.getId());
            if (dto != null) {
                result.add(dto);
            }
        }
        return result;
    }

    private Track resolveSkill(String trackName) {
        return trackRepository.findBySlugAndActiveTrue(trackName.trim())
                .orElseThrow(() -> new EntityNotFoundException("Track not found: " + trackName));
    }

}
