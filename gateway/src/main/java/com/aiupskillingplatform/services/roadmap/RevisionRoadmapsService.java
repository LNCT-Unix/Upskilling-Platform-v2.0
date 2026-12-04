
package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.revisionroadmaps.*;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.repositories.*;
import com.aiupskillingplatform.services.milestone.MilestoneService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class RevisionRoadmapsService {

    private final RoadmapServiceClient roadmapService;
    private final MilestoneAttemptRepository attempts;
    private final MilestoneAttemptQuestionRepository questions;
    private final SkillRepository skills;

    // Automatically generate roadmap when a milestone is failed
    public void generateOnMilestoneFailure(User user, MilestoneAttempt attempt,
                                           List<MilestoneAttemptQuestion> answers, int score, int total) {
        try {
            ResponseEntity<String> response = roadmapService.generateRevision(
                    buildPayload(user, attempt, answers, score, total, null));

            if (!response.getStatusCode().is2xxSuccessful())
                log.warn("Roadmap service returned {} for attempt {}", response.getStatusCode(), attempt.getId());

        } catch (Exception ex) {
            log.warn("Could not generate revision roadmap for attempt {}: {}", attempt.getId(), ex.getMessage());
        }
    }

    // Manually generate roadmap for a failed attempt
    @Transactional(readOnly = true)
    public ResponseEntity<String> generateForFailedAttempt(User user, GenerateRevisionRoadmapRequest request) {
        MilestoneAttempt attempt = resolveFailedAttempt(user, request);
        List<MilestoneAttemptQuestion> answers =
                questions.findByAttemptIdOrderByQuestionOrderAsc(attempt.getId());

        int total = answers.isEmpty() ? MilestoneService.QUESTIONS_PER_ATTEMPT : answers.size();
        int score = attempt.getScore() == null ? 0 : attempt.getScore();

        String requestId = hasText(request.requestId()) ? request.requestId().trim() : null;

        return roadmapService.generateRevision(
                buildPayload(user, attempt, answers, score, total, requestId));
    }

    // Find the failed attempt using attemptId or skillId/skillSlug
    private MilestoneAttempt resolveFailedAttempt(User user, GenerateRevisionRoadmapRequest request) {
        if (request == null) throw badRequest("attemptId, skillId, or skillSlug is required");

        if (hasText(request.attemptId())) {
            UUID id = parseUuid(request.attemptId(), "attemptId");

            MilestoneAttempt attempt = attempts.findById(id)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                            "Milestone attempt not found: " + id));

            if (!attempt.getUser().getId().equals(user.getId()))
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Access denied to milestone attempt");

            return requireFailed(attempt);
        }

        Skill skill = resolveSkill(request);

        MilestoneAttempt latest = attempts.findTopByUserIdAndSkillIdAndStatusOrderByCompletedAtDesc(
                        user.getId(), skill.getId(), MilestoneService.STATUS_COMPLETED)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "No completed milestone attempt found for skill: " + skill.getSlug()));

        if (hasPassed(latest))
            throw badRequest("Latest milestone attempt for skill " + skill.getSlug() + " already passed");

        return latest;
    }

    // Ensure the attempt is completed and failed
    private MilestoneAttempt requireFailed(MilestoneAttempt attempt) {
        if (!MilestoneService.STATUS_COMPLETED.equalsIgnoreCase(attempt.getStatus()))
            throw badRequest("Milestone attempt is not completed yet");

        if (hasPassed(attempt))
            throw badRequest("Revision roadmap is only generated for failed attempts");

        return attempt;
    }

    // Find skill using ID or slug
    private Skill resolveSkill(GenerateRevisionRoadmapRequest request) {
        if (hasText(request.skillId())) {
            UUID id = parseUuid(request.skillId(), "skillId");
            return skills.findById(id)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Skill not found: " + id));
        }

        if (hasText(request.skillSlug())) {
            String slug = request.skillSlug().trim();
            return skills.findBySlug(slug)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Skill not found: " + slug));
        }

        throw badRequest("attemptId, skillId, or skillSlug is required");
    }

    // Build payload containing incorrect questions
    private RevisionRoadmapPayloadDTO buildPayload(User user, MilestoneAttempt attempt,
                                                   List<MilestoneAttemptQuestion> answers, int score, int total, String requestId) {

        Skill skill = attempt.getSkill();

        List<WrongQuestionDTO> wrong = (answers == null ? List.<MilestoneAttemptQuestion>of() : answers)
                .stream()
                .filter(a -> !Boolean.TRUE.equals(a.getIsCorrect()) && a.getQuestion() != null)
                .map(a -> {
                    MilestoneQuestion q = a.getQuestion();
                    return new WrongQuestionDTO(q.getQuestionText(), q.getExplanation(),
                            q.getDifficulty(), q.getNode() == null ? null : q.getNode().getTitle());
                })
                .toList();

        return new RevisionRoadmapPayloadDTO(
                user.getId().toString(), skill.getId().toString(), skill.getSlug(),
                skill.getName(), attempt.getId().toString(), requestId, score, total, wrong);
    }

    private boolean hasPassed(MilestoneAttempt attempt) {
        return attempt.getScore() != null && attempt.getScore() >= MilestoneService.PASS_SCORE_THRESHOLD;
    }

    private boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private UUID parseUuid(String value, String field) {
        try {
            return UUID.fromString(value.trim());
        } catch (IllegalArgumentException ex) {
            throw badRequest("Invalid UUID format for " + field);
        }
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
