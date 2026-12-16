package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.revisionroadmaps.ExistingTopicDTO;
import com.aiupskillingplatform.dto.revisionroadmaps.GenerateRevisionRoadmapRequest;
import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapPayloadDTO;
import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapStatusResponse;
import com.aiupskillingplatform.dto.revisionroadmaps.UpdateRevisionChecklistRequest;
import com.aiupskillingplatform.dto.revisionroadmaps.WrongQuestionDTO;
import com.aiupskillingplatform.entities.MilestoneAttempt;
import com.aiupskillingplatform.entities.MilestoneAttemptQuestion;
import com.aiupskillingplatform.entities.MilestoneQuestion;
import com.aiupskillingplatform.entities.RoadmapResource;
import com.aiupskillingplatform.entities.RoadmapStep;
import com.aiupskillingplatform.entities.RoadmapTopic;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.MilestoneAttemptQuestionRepository;
import com.aiupskillingplatform.repositories.MilestoneAttemptRepository;
import com.aiupskillingplatform.repositories.RoadmapResourceRepository;
import com.aiupskillingplatform.repositories.RoadmapStepRepository;
import com.aiupskillingplatform.repositories.RoadmapTopicRepository;
import com.aiupskillingplatform.repositories.SkillRepository;
import com.aiupskillingplatform.services.milestone.MilestoneService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class RevisionRoadmapsService {

    private final RevisionRoadmapsClient revisionRoadmapsClient;
    private final RoadmapKafkaProducer roadmapKafkaProducer;
    private final RoadmapRevisionStatusStore statusStore;
    private final MilestoneAttemptRepository milestoneAttemptRepository;
    private final MilestoneAttemptQuestionRepository milestoneAttemptQuestionRepository;
    private final SkillRepository skillRepository;
    private final RoadmapStepRepository roadmapStepRepository;
    private final RoadmapTopicRepository roadmapTopicRepository;
    private final RoadmapResourceRepository roadmapResourceRepository;

    /**
     * Non-blocking trigger invoked when a learner fails a milestone attempt.
     * Publishes the revision request to Kafka and isolates errors so the PostgreSQL attempt submission never rolls back.
     */
    public void generateOnMilestoneFailure(
            User user,
            MilestoneAttempt attempt,
            List<MilestoneAttemptQuestion> attemptQuestions,
            int score,
            int totalQuestions
    ) {
        try {
            RevisionRoadmapPayloadDTO payload = buildPayload(user, attempt, attemptQuestions, score, totalQuestions, null);
            roadmapKafkaProducer.publishRevisionRequest(payload);
        } catch (Exception ex) {
            log.warn("Failed to queue revision roadmap for user {} attempt {}: {}",
                    user.getId(), attempt.getId(), ex.getMessage());
        }
    }

    /**
     * Explicit endpoint handler to queue a revision roadmap generation request via Kafka
     * for a failed milestone attempt.
     */
    @Transactional(readOnly = true)
    public RevisionRoadmapStatusResponse generateForFailedAttempt(User user, GenerateRevisionRoadmapRequest request) {
        MilestoneAttempt attempt = resolveFailedAttempt(user, request);
        List<MilestoneAttemptQuestion> attemptQuestions =
                milestoneAttemptQuestionRepository.findByAttemptIdOrderByQuestionOrderAsc(attempt.getId());

        int totalQuestions = attemptQuestions.isEmpty() ? MilestoneService.QUESTIONS_PER_ATTEMPT : attemptQuestions.size();
        int score = attempt.getScore() != null ? attempt.getScore() : 0;
        String requestId = (request != null && request.getRequestId() != null && !request.getRequestId().isBlank())
                ? request.getRequestId().trim()
                : UUID.randomUUID().toString();

        RevisionRoadmapPayloadDTO payload = buildPayload(user, attempt, attemptQuestions, score, totalQuestions, requestId);
        return roadmapKafkaProducer.publishRevisionRequest(payload);
    }

    public RevisionRoadmapStatusResponse getRevisionRequestStatus(String requestId, UUID userId) {
        return statusStore.getStatus(requestId, userId);
    }

    public ResponseEntity<String> getMyRevisionRoadmaps(
            UUID userId,
            String skillSlug,
            String skillId,
            Boolean includeArchived
    ) {
        return revisionRoadmapsClient.getMyRevisionRoadmaps(userId.toString(), skillSlug, skillId, includeArchived);
    }

    public ResponseEntity<String> updateChecklistItem(
            String adaptationId,
            UUID userId,
            UpdateRevisionChecklistRequest request
    ) {
        return revisionRoadmapsClient.updateChecklistItem(adaptationId, userId.toString(), request);
    }

    private MilestoneAttempt resolveFailedAttempt(User user, GenerateRevisionRoadmapRequest request) {
        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "attemptId, skillId, or skillSlug is required");
        }

        if (request.getAttemptId() != null && !request.getAttemptId().isBlank()) {
            UUID attemptId = parseUuid(request.getAttemptId(), "attemptId");
            MilestoneAttempt attempt = milestoneAttemptRepository.findById(attemptId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Milestone attempt not found: " + attemptId));

            if (!attempt.getUser().getId().equals(user.getId())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Access denied to milestone attempt");
            }
            if (!MilestoneService.STATUS_COMPLETED.equalsIgnoreCase(attempt.getStatus())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Milestone attempt is not completed yet");
            }
            if (attempt.getScore() != null && attempt.getScore() >= MilestoneService.PASS_SCORE_THRESHOLD) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Revision roadmap is only generated for failed attempts");
            }
            return attempt;
        }

        Skill skill = resolveSkill(request);
        MilestoneAttempt latestCompleted = milestoneAttemptRepository
                .findTopByUserIdAndSkillIdAndStatusOrderByCompletedAtDesc(
                        user.getId(), skill.getId(), MilestoneService.STATUS_COMPLETED)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "No completed milestone attempt found for skill: " + skill.getSlug()));

        if (latestCompleted.getScore() != null && latestCompleted.getScore() >= MilestoneService.PASS_SCORE_THRESHOLD) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Latest milestone attempt for skill " + skill.getSlug() + " already passed");
        }
        return latestCompleted;
    }

    private Skill resolveSkill(GenerateRevisionRoadmapRequest request) {
        if (request.getSkillId() != null && !request.getSkillId().isBlank()) {
            UUID skillId = parseUuid(request.getSkillId(), "skillId");
            return skillRepository.findById(skillId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Skill not found: " + skillId));
        }
        if (request.getSkillSlug() != null && !request.getSkillSlug().isBlank()) {
            String slug = request.getSkillSlug().trim();
            return skillRepository.findBySlug(slug)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Skill not found: " + slug));
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "attemptId, skillId, or skillSlug is required");
    }

    private RevisionRoadmapPayloadDTO buildPayload(
            User user,
            MilestoneAttempt attempt,
            List<MilestoneAttemptQuestion> attemptQuestions,
            int score,
            int totalQuestions,
            String requestId
    ) {
        Skill skill = attempt.getSkill();

        List<WrongQuestionDTO> wrongQuestions = new ArrayList<>();
        if (attemptQuestions != null) {
            for (MilestoneAttemptQuestion maq : attemptQuestions) {
                if (!Boolean.TRUE.equals(maq.getIsCorrect()) && maq.getQuestion() != null) {
                    MilestoneQuestion q = maq.getQuestion();
                    wrongQuestions.add(WrongQuestionDTO.builder()
                            .questionText(q.getQuestionText())
                            .explanation(q.getExplanation())
                            .difficulty(q.getDifficulty())
                            .topicName(q.getNode() != null ? q.getNode().getTitle() : null)
                            .build());
                }
            }
        }

        List<ExistingTopicDTO> existingTopics = new ArrayList<>();
        Set<String> existingUrls = new LinkedHashSet<>();

        resolveStepForSkill(skill).ifPresent(step -> {
            List<RoadmapTopic> topics = roadmapTopicRepository.findByStepIdOrderByOrderAsc(step.getId());
            for (RoadmapTopic topic : topics) {
                existingTopics.add(ExistingTopicDTO.builder()
                        .name(topic.getName())
                        .points(topic.getPoints() != null ? topic.getPoints() : Collections.emptyList())
                        .build());

                List<RoadmapResource> resources = roadmapResourceRepository.findByTopicId(topic.getId());
                for (RoadmapResource resource : resources) {
                    if (resource.getUrl() != null && !resource.getUrl().isBlank()) {
                        existingUrls.add(resource.getUrl().trim());
                    }
                }
            }
        });

        return RevisionRoadmapPayloadDTO.builder()
                .userId(user.getId().toString())
                .skillId(skill.getId().toString())
                .skillSlug(skill.getSlug())
                .skillName(skill.getName())
                .attemptId(attempt.getId().toString())
                .requestId(requestId)
                .score(score)
                .totalQuestions(totalQuestions)
                .wrongQuestions(wrongQuestions)
                .existingTopics(existingTopics)
                .existingResourceUrls(new ArrayList<>(existingUrls))
                .build();
    }

    private Optional<RoadmapStep> resolveStepForSkill(Skill skill) {
        if (skill == null || skill.getName() == null) {
            return Optional.empty();
        }
        Optional<RoadmapStep> exact = roadmapStepRepository.findFirstByTitleIgnoreCase(skill.getName().trim());
        if (exact.isPresent()) {
            return exact;
        }
        String normalizedSkillName = skill.getName().trim().toLowerCase();
        return roadmapStepRepository.findAllByOrderByIdAsc().stream()
                .filter(step -> step.getTitle() != null
                        && normalizedSkillName.startsWith(step.getTitle().trim().toLowerCase()))
                .findFirst();
    }

    private UUID parseUuid(String raw, String field) {
        try {
            return UUID.fromString(raw.trim());
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid UUID format for " + field);
        }
    }
}
