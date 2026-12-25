package com.aiupskillingplatform.services.github;

import com.aiupskillingplatform.dto.github.GitHubQuestionsGeneratedEvent;
import com.aiupskillingplatform.dto.github.GitHubSubmissionRequestEvent;
import com.aiupskillingplatform.dto.github.GitHubVerificationCompletedEvent;
import com.aiupskillingplatform.dto.github.GitHubVerificationRequestEvent;
import com.aiupskillingplatform.dto.github.GitHubVerificationStatusResponse;
import com.aiupskillingplatform.dto.github.StartGitHubVerificationRequest;
import com.aiupskillingplatform.dto.github.SubmitGitHubVerificationRequest;
import com.aiupskillingplatform.entities.GitHubRepository;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.Track;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.entities.UserSkillMastery;
import com.aiupskillingplatform.repositories.GitHubRepositoryRepository;
import com.aiupskillingplatform.repositories.SkillRepository;
import com.aiupskillingplatform.repositories.TrackRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.repositories.UserSkillMasteryRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class GitHubVerificationService {

    private final GitHubVerificationKafkaProducer kafkaProducer;
    private final GitHubVerificationStatusStore statusStore;
    private final GitHubRepositoryRepository gitHubRepositoryRepository;
    private final TrackRepository trackRepository;
    private final SkillRepository skillRepository;
    private final UserRepository userRepository;
    private final UserSkillMasteryRepository masteryRepository;

    public GitHubVerificationStatusResponse startVerification(
            StartGitHubVerificationRequest request,
            Authentication authentication
    ) {
        User user = getAuthenticatedUser(authentication);
        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Request body is required");
        }

        String repoUrl = resolveRepoUrl(user, request);
        Skill skill = resolveOptionalSkill(request.getSkillId(), request.getSkillSlug());
        String topicOrMilestone = hasText(request.getTopicOrMilestone())
                ? request.getTopicOrMilestone().trim()
                : (skill != null ? skill.getName() : null);
        String requestId = hasText(request.getRequestId())
                ? request.getRequestId().trim()
                : UUID.randomUUID().toString();

        String skillId = skill != null ? skill.getId().toString() : trimOrNull(request.getSkillId());
        String skillSlug = skill != null ? skill.getSlug() : trimOrNull(request.getSkillSlug());

        GitHubVerificationRequestEvent event = new GitHubVerificationRequestEvent(
                requestId,
                user.getId().toString(),
                repoUrl,
                trimOrNull(request.getBranch()),
                trimOrNull(request.getTargetPath()),
                topicOrMilestone,
                skillId,
                skillSlug,
                trimOrNull(request.getTaskDescription())
        );

        GitHubVerificationStatusResponse queued = statusStore.markRequestQueued(
                requestId,
                user.getId().toString(),
                topicOrMilestone,
                skillSlug
        );
        kafkaProducer.sendVerificationRequest(event);
        return queued;
    }

    public GitHubVerificationStatusResponse submitAnswers(
            String sessionId,
            SubmitGitHubVerificationRequest request,
            Authentication authentication
    ) {
        User user = getAuthenticatedUser(authentication);
        if (!hasText(sessionId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "sessionId is required");
        }
        if (request == null || request.getUserAnswers() == null || request.getUserAnswers().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "userAnswers is required");
        }

        String trimmedSessionId = sessionId.trim();
        String submissionId = hasText(request.getSubmissionId())
                ? request.getSubmissionId().trim()
                : UUID.randomUUID().toString();

        GitHubSubmissionRequestEvent event = new GitHubSubmissionRequestEvent(
                submissionId,
                trimmedSessionId,
                user.getId().toString(),
                request.getUserAnswers()
        );

        GitHubVerificationStatusResponse submitted = statusStore.markSubmissionQueued(
                trimmedSessionId,
                user.getId().toString()
        );
        kafkaProducer.sendSubmissionRequest(event);
        return submitted;
    }

    public GitHubVerificationStatusResponse getRequestStatus(String requestId, Authentication authentication) {
        User user = getAuthenticatedUser(authentication);
        return statusStore.getStatusByRequestId(requestId, user.getId());
    }

    public GitHubVerificationStatusResponse getSessionStatus(String sessionId, Authentication authentication) {
        User user = getAuthenticatedUser(authentication);
        return statusStore.getStatus(sessionId, user.getId());
    }

    public List<GitHubVerificationStatusResponse> getUserSessions(Authentication authentication) {
        User user = getAuthenticatedUser(authentication);
        return statusStore.getSessionsForUser(user.getId());
    }

    /**
     * Handles a {@code github.verification.questions.generated} Kafka event
     * and stores the generated sessionId and questions for status polling.
     */
    public void handleQuestionsGeneratedEvent(GitHubQuestionsGeneratedEvent event) {
        if (event == null || (!hasText(event.requestId()) && !hasText(event.sessionId()))) {
            log.warn("Ignoring invalid github.verification.questions.generated event: {}", event);
            return;
        }

        String registeredSkillSlug = statusStore.getRegisteredSkillSlug(event.requestId(), event.sessionId());
        String resolvedSkillSlug = hasText(event.skillSlug()) ? event.skillSlug() : registeredSkillSlug;
        statusStore.markQuestionsGenerated(event, resolvedSkillSlug);

        log.info("Received github.verification.questions.generated: requestId={}, sessionId={}, userId={}, status={}",
                event.requestId(), event.sessionId(), event.userId(), event.status());
    }

    /**
     * Idempotently processes a {@code github.verification.completed} Kafka event.
     * When {@code status == "PASSED"} and a matching active skill is resolved,
     * updates {@code user_skill_mastery} in PostgreSQL.
     */
    @Transactional
    public void handleCompletedEvent(GitHubVerificationCompletedEvent event) {
        GitHubVerificationCompletedEvent.Payload payload = event != null ? event.resolvePayload() : null;
        if (payload == null || (!hasText(payload.sessionId()) && !hasText(event.requestId()))) {
            log.warn("Ignoring invalid github.verification.completed event: {}", event);
            return;
        }

        if (!statusStore.markEventProcessingIfNew(event.eventId(), payload.sessionId())) {
            log.debug("Skipping duplicate github.verification.completed eventId={} sessionId={}",
                    event.eventId(), payload.sessionId());
            return;
        }

        log.info("Received github.verification.completed: eventId={}, sessionId={}, userId={}, repo={}, status={}",
                event.eventId(), payload.sessionId(), payload.userId(),
                payload.repositoryFullName(), payload.status());

        String registeredSkillSlug = statusStore.getRegisteredSkillSlug(event.requestId(), payload.sessionId());
        String eventSkillSlug = hasText(payload.skillSlug()) ? payload.skillSlug() : registeredSkillSlug;
        Skill matchedSkill = resolveSkillForCompletedEvent(payload.skillId(), eventSkillSlug, payload.topicOrMilestone());
        String resolvedSkillSlug = matchedSkill != null ? matchedSkill.getSlug() : eventSkillSlug;
        String skillStatus = null;

        if ("PASSED".equalsIgnoreCase(payload.status()) && matchedSkill != null && hasText(payload.userId())) {
            skillStatus = updateSkillMasteryOnPass(payload.userId(), matchedSkill, payload.evaluation());
        }

        statusStore.markFromKafkaEvent(event, resolvedSkillSlug, skillStatus);
    }

    private String updateSkillMasteryOnPass(
            String rawUserId,
            Skill skill,
            GitHubVerificationCompletedEvent.Evaluation evaluation
    ) {
        try {
            UUID userId = UUID.fromString(rawUserId.trim());
            Optional<User> userOpt = userRepository.findById(userId);
            if (userOpt.isEmpty()) {
                log.warn("Cannot update skill mastery: user {} not found in PostgreSQL", rawUserId);
                return null;
            }
            User user = userOpt.get();

            UserSkillMastery mastery = masteryRepository.findByUserIdAndSkillId(user.getId(), skill.getId())
                    .orElseGet(() -> {
                        UserSkillMastery m = new UserSkillMastery();
                        m.setUser(user);
                        m.setSkill(skill);
                        m.setCreatedAt(Instant.now());
                        return m;
                    });

            double scorePct = (evaluation != null && evaluation.score() != null) ? evaluation.score() : 100.0;
            mastery.setStatus("MASTERED");
            if (mastery.getMasteryScore() == null || scorePct > mastery.getMasteryScore()) {
                mastery.setMasteryScore(scorePct);
            }
            mastery.setEvidenceCount((mastery.getEvidenceCount() != null ? mastery.getEvidenceCount() : 0) + 1);
            mastery.setUpdatedAt(Instant.now());
            masteryRepository.save(mastery);

            log.info("Updated user_skill_mastery to MASTERED for userId={}, skillSlug={}",
                    user.getId(), skill.getSlug());
            return mastery.getStatus();
        } catch (Exception ex) {
            log.warn("Failed to update user_skill_mastery for userId={}, skillSlug={}: {}",
                    rawUserId, skill.getSlug(), ex.getMessage());
            return null;
        }
    }

    private User getAuthenticatedUser(Authentication auth) {
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        return userRepository.findByEmail(auth.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
    }

    private String resolveRepoUrl(User user, StartGitHubVerificationRequest request) {
        if (hasText(request.getRepoUrl())) {
            return request.getRepoUrl().trim();
        }
        if (hasText(request.getTrack())) {
            Track track = resolveTrack(request.getTrack().trim());
            GitHubRepository linkedRepo = gitHubRepositoryRepository
                    .findByUserIdAndTrackId(user.getId(), track.getId())
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND,
                            "No GitHub repository configured for track '" + track.getSlug()
                                    + "'. Provide repoUrl or link a repository first."
                    ));
            return linkedRepo.getRepoUrl();
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Either repoUrl or track is required");
    }

    private Track resolveTrack(String trackIdentifier) {
        try {
            UUID trackId = UUID.fromString(trackIdentifier);
            return trackRepository.findByIdAndActiveTrue(trackId)
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND, "Track not found with id: " + trackIdentifier));
        } catch (IllegalArgumentException ex) {
            return trackRepository.findBySlugAndActiveTrue(trackIdentifier.toLowerCase())
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND, "Track not found with slug: " + trackIdentifier));
        }
    }

    private Skill resolveOptionalSkill(String rawSkillId, String rawSkillSlug) {
        if (hasText(rawSkillId)) {
            try {
                UUID skillId = UUID.fromString(rawSkillId.trim());
                return skillRepository.findByIdAndActiveTrue(skillId)
                        .orElseThrow(() -> new ResponseStatusException(
                                HttpStatus.NOT_FOUND, "Skill not found with id: " + rawSkillId));
            } catch (IllegalArgumentException ex) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid UUID format for skillId");
            }
        }
        if (hasText(rawSkillSlug)) {
            return skillRepository.findBySlugAndActiveTrue(rawSkillSlug.trim().toLowerCase())
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND, "Skill not found with slug: " + rawSkillSlug));
        }
        return null;
    }

    private Skill resolveSkillForCompletedEvent(String eventSkillId, String skillSlug, String topicOrMilestone) {
        if (hasText(eventSkillId)) {
            try {
                Optional<Skill> byId = skillRepository.findByIdAndActiveTrue(UUID.fromString(eventSkillId.trim()));
                if (byId.isPresent()) {
                    return byId.get();
                }
            } catch (IllegalArgumentException ignored) {
                // Fall back to slug lookup below.
            }
        }
        if (hasText(skillSlug)) {
            Optional<Skill> bySlug = skillRepository.findBySlugAndActiveTrue(skillSlug.trim().toLowerCase());
            if (bySlug.isPresent()) {
                return bySlug.get();
            }
        }
        if (hasText(topicOrMilestone)) {
            return skillRepository.findBySlugAndActiveTrue(topicOrMilestone.trim().toLowerCase()).orElse(null);
        }
        return null;
    }

    private boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    private String trimOrNull(String s) {
        return hasText(s) ? s.trim() : null;
    }
}
