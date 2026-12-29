package com.aiupskillingplatform.services.milestone;

import com.aiupskillingplatform.dto.milestone.*;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.repositories.*;
import com.aiupskillingplatform.services.mentor.LearningActivityService;
import com.aiupskillingplatform.services.roadmap.RevisionRoadmapsService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class MilestoneService {

    public static final int QUESTIONS_PER_ATTEMPT = 8;
    public static final int PASS_SCORE_THRESHOLD = 6; // 6 / 8 = 75%
    public static final String STATUS_IN_PROGRESS = "IN_PROGRESS";
    public static final String STATUS_COMPLETED = "COMPLETED";
    public static final String STATUS_ABANDONED = "ABANDONED";

    private final MilestoneQuestionRepository milestoneQuestionRepository;
    private final MilestoneAttemptRepository attemptRepository;
    private final MilestoneAttemptQuestionRepository attemptQuestionRepository;
    private final SkillRepository skillRepository;
    // private final RoadmapNodeRepository roadmapNodeRepository;
    private final UserSkillMasteryRepository masteryRepository;
    private final UserRepository userRepository;
    private final RevisionRoadmapsService revisionRoadmapsService;
    private final LearningActivityService learningActivityService;

    // API 1: Start (or resume) a milestone attempt for a skill.
    @Transactional
    public StartMilestoneResponse startMilestone(StartMilestoneRequest request, Authentication authentication) {
        User user = currentUser(authentication);
        Skill skill = resolveSkill(request);

        List<MilestoneAttempt> inProgress = attemptRepository
                .findByUserIdAndSkillIdAndStatusOrderByStartedAtDesc(user.getId(), skill.getId(), STATUS_IN_PROGRESS);
        if (!inProgress.isEmpty()) {
            MilestoneAttempt attempt = inProgress.get(0);
            if (inProgress.size() > 1) {
                List<MilestoneAttempt> duplicates = inProgress.subList(1, inProgress.size());
                duplicates.forEach(dup -> dup.setStatus(STATUS_ABANDONED));
                attemptRepository.saveAll(duplicates);
                log.warn("Abandoned {} duplicate IN_PROGRESS attempts for user {} on skill {}",
                        duplicates.size(), user.getId(), skill.getName());
            }
            log.info("Resuming IN_PROGRESS attempt {} for user {} on skill {}", attempt.getId(), user.getId(),
                    skill.getName());
            return buildStartResponse(attempt, skill);
        }

        List<MilestoneQuestion> selected = pickQuestions(skill, user);
        MilestoneAttempt attempt = createAttempt(user, skill);
        assignQuestions(attempt, selected);

        log.info("Created milestone attempt {} (#{}) for user {} on skill {}",
                attempt.getId(), attempt.getAttemptNumber(), user.getId(), skill.getName());
        return buildStartResponse(attempt, skill);
    }

    // API 2: Fetch questions and saved answers for an attempt.
    @Transactional(readOnly = true)
    public GetMilestoneResponse getMilestone(String attemptIdStr, Authentication authentication) {
        MilestoneAttempt attempt = loadOwnedAttempt(attemptIdStr, currentUser(authentication));
        List<MilestoneQuestionDTO> questions = attemptQuestionRepository
                .findByAttemptIdOrderByQuestionOrderAsc(attempt.getId())
                .stream()
                .map(this::toQuestionDto)
                .toList();

        return GetMilestoneResponse.builder()
                .attemptId(attempt.getId().toString())
                .status(attempt.getStatus())
                .totalQuestions(questions.size())
                .questions(questions)
                .build();
    }

    // API 3: Save a single selected answer (A-D) while the attempt is in progress.
    // //
    @Transactional
    public SaveAnswerResponse saveAnswer(String attemptIdStr, String questionIdStr,
            SaveAnswerRequest request, Authentication authentication) {
        //
        MilestoneAttempt attempt = loadOwnedAttempt(attemptIdStr, currentUser(authentication));
        if (!STATUS_IN_PROGRESS.equalsIgnoreCase(attempt.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Cannot save answer. Attempt is already " + attempt.getStatus());
        }
        // to convert the strint to uuid.
        UUID questionId = parseUuid(questionIdStr, "questionId");
        MilestoneAttemptQuestion maq = attemptQuestionRepository
                .findByAttemptIdAndQuestionId(attempt.getId(), questionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Question " + questionIdStr + " is not assigned to attempt " + attemptIdStr));

        String answer = normalizeAnswer(request.getSelectedAnswer());
        maq.setSelectedAnswer(answer);
        attemptQuestionRepository.save(maq);

        learningActivityService.recordActivity(
                attempt.getUser().getId(),
                attempt.getSkill() != null && attempt.getSkill().getTrack() != null ? attempt.getSkill().getTrack().getId() : null,
                attempt.getSkill() != null ? attempt.getSkill().getId() : null,
                "MILESTONE_ANSWER",
                questionId.toString()
        );

        return SaveAnswerResponse.builder()
                .attemptId(attempt.getId().toString())
                .questionId(questionId.toString())
                .selectedAnswer(answer)
                .saved(true)
                .build();
    }

    // API 4: Grade the attempt, update mastery or trigger a revision roadmap, and
    // return the result. //
    @Transactional
    public SubmitMilestoneResponse submitMilestone(String attemptIdStr, Authentication authentication) {
        User user = currentUser(authentication);
        MilestoneAttempt attempt = loadOwnedAttempt(attemptIdStr, user);
        ensureSubmittable(attempt);

        List<MilestoneAttemptQuestion> attemptQuestions = attemptQuestionRepository
                .findByAttemptIdOrderByQuestionOrderAsc(attempt.getId());

        int correctCount = gradeQuestions(attemptQuestions);
        int total = attemptQuestions.size();
        boolean passed = correctCount >= PASS_SCORE_THRESHOLD;

        attempt.setStatus(STATUS_COMPLETED);
        attempt.setScore(correctCount);
        attempt.setCompletedAt(Instant.now());
        attemptRepository.save(attempt);

        learningActivityService.recordActivity(
                user.getId(),
                attempt.getSkill() != null && attempt.getSkill().getTrack() != null ? attempt.getSkill().getTrack().getId() : null,
                attempt.getSkill() != null ? attempt.getSkill().getId() : null,
                "MILESTONE_SUBMIT",
                attempt.getId().toString()
        );

        if (passed) {
            updateSkillMasteryOnPass(user, attempt.getSkill(), correctCount, total);
        } else {
            revisionRoadmapsService.generateOnMilestoneFailure(user, attempt, attemptQuestions, correctCount, total);
        }

        log.info("User {} submitted attempt {} for skill {}. Score: {}/{}, Passed: {}",
                user.getId(), attempt.getId(), attempt.getSkill().getName(), correctCount, total, passed);

        return SubmitMilestoneResponse.builder()
                .attemptId(attempt.getId().toString())
                .status(STATUS_COMPLETED)
                .totalQuestions(total)
                .correctAnswers(correctCount)
                .incorrectAnswers(total - correctCount)
                .score(correctCount)
                .passed(passed)
                .build();
    }

    // Helpers

    private MilestoneAttempt createAttempt(User user, Skill skill) {
        int nextAttemptNumber = attemptRepository
                .findMaxAttemptNumberByUserIdAndSkillId(user.getId(), skill.getId())
                .orElse(0) + 1;

        MilestoneAttempt attempt = new MilestoneAttempt();
        attempt.setUser(user);
        attempt.setSkill(skill);
        attempt.setAttemptNumber(nextAttemptNumber);
        attempt.setStatus(STATUS_IN_PROGRESS);
        attempt.setStartedAt(Instant.now());
        return attemptRepository.save(attempt);
    }

    private void assignQuestions(MilestoneAttempt attempt, List<MilestoneQuestion> questions) {
        List<MilestoneAttemptQuestion> rows = new ArrayList<>(questions.size());
        for (int i = 0; i < questions.size(); i++) {
            MilestoneAttemptQuestion row = new MilestoneAttemptQuestion();
            row.setAttempt(attempt);
            row.setQuestion(questions.get(i));
            row.setQuestionOrder(i + 1);
            rows.add(row);
        }
        attemptQuestionRepository.saveAll(rows);
    }

    // Picks 8 active questions, prioritizing questions the user hasn't seen yet for
    // this skill.
    private List<MilestoneQuestion> pickQuestions(Skill skill, User user) {
        List<MilestoneQuestion> active = milestoneQuestionRepository.findBySkillIdAndIsActiveTrue(skill.getId());
        if (active.size() < QUESTIONS_PER_ATTEMPT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Insufficient active questions available for milestone test for skill: " + skill.getName()
                            + ". Required: " + QUESTIONS_PER_ATTEMPT + ", Available: " + active.size());
        }

        Set<UUID> usedIds = new HashSet<>(
                attemptQuestionRepository.findUsedQuestionIdsByUserAndSkill(user.getId(), skill.getId()));
        List<MilestoneQuestion> fresh = new ArrayList<>();
        List<MilestoneQuestion> seen = new ArrayList<>();
        for (MilestoneQuestion q : active) {
            (usedIds.contains(q.getId()) ? seen : fresh).add(q);
        }

        Collections.shuffle(fresh);
        if (fresh.size() >= QUESTIONS_PER_ATTEMPT) {
            return new ArrayList<>(fresh.subList(0, QUESTIONS_PER_ATTEMPT));
        }

        Collections.shuffle(seen);
        List<MilestoneQuestion> pool = new ArrayList<>(fresh);
        pool.addAll(seen.subList(0, QUESTIONS_PER_ATTEMPT - pool.size()));
        Collections.shuffle(pool);
        return pool;
    }

    private int gradeQuestions(List<MilestoneAttemptQuestion> attemptQuestions) {
        int correctCount = 0;
        for (MilestoneAttemptQuestion maq : attemptQuestions) {
            String expected = maq.getQuestion().getCorrectAnswer();
            String selected = maq.getSelectedAnswer();
            boolean correct = expected != null && selected != null && expected.trim().equalsIgnoreCase(selected.trim());
            maq.setIsCorrect(correct);
            if (correct) {
                correctCount++;
            }
        }
        attemptQuestionRepository.saveAll(attemptQuestions);
        return correctCount;
    }

    private void updateSkillMasteryOnPass(User user, Skill skill, int score, int totalQuestions) {
        try {
            UserSkillMastery mastery = masteryRepository.findByUserIdAndSkillId(user.getId(), skill.getId())
                    .orElseGet(() -> {
                        UserSkillMastery m = new UserSkillMastery();
                        m.setUser(user);
                        m.setSkill(skill);
                        m.setCreatedAt(Instant.now());
                        return m;
                    });

            double pct = ((double) score / totalQuestions) * 100.0;
            mastery.setStatus("MASTERED");
            if (mastery.getMasteryScore() == null || pct > mastery.getMasteryScore()) {
                mastery.setMasteryScore(pct);
            }
            mastery.setEvidenceCount((mastery.getEvidenceCount() != null ? mastery.getEvidenceCount() : 0) + 1);
            mastery.setUpdatedAt(Instant.now());
            masteryRepository.save(mastery);
        } catch (Exception e) {
            log.warn("Could not update user_skill_mastery for user {} and skill {}: {}", user.getId(), skill.getId(),
                    e.getMessage());
        }
    }

    private MilestoneAttempt loadOwnedAttempt(String attemptIdStr, User user) {
        UUID attemptId = parseUuid(attemptIdStr, "attemptId");
        MilestoneAttempt attempt = attemptRepository.findById(attemptId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Milestone attempt not found: " + attemptIdStr));
        // ownership check (IDOR)
        if (!attempt.getUser().getId().equals(user.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Access denied to milestone attempt");
        }
        return attempt;
    }

    private void ensureSubmittable(MilestoneAttempt attempt) {
        if (STATUS_COMPLETED.equalsIgnoreCase(attempt.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Attempt has already been submitted and completed.");
        }
        if (STATUS_ABANDONED.equalsIgnoreCase(attempt.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot submit an abandoned attempt.");
        }
    }

    private User currentUser(Authentication auth) {
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User must be authenticated");
        }
        return userRepository.findByEmail(auth.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
    }

    private Skill resolveSkill(StartMilestoneRequest request) {
        String identifier = firstNonBlank(request.getSkillId(), request.getSkillSlug());
        // if (identifier == null && hasText(request.getNodeId())) {
        // RoadmapNode node = resolveNode(request.getNodeId());
        // if (node.getRoadmap() != null && node.getRoadmap().getSkill() != null) {
        // return node.getRoadmap().getSkill();
        // }
        // }
        if (identifier == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "skillId or skillSlug is required");
        }

        UUID uuid = tryParseUuid(identifier);
        if (uuid != null) {
            return skillRepository.findById(uuid)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                            "Skill not found with id: " + identifier));
        }
        return skillRepository.findBySlug(identifier)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Skill not found with slug: " + identifier));
    }

    // private RoadmapNode resolveNode(String nodeId) {
    /*
     * if (!hasText(nodeId)) {
     * throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
     * "nodeId is required");
     * }
     * String cleanId = nodeId.trim();
     * UUID uuid = tryParseUuid(cleanId);
     * if (uuid != null) {
     * return roadmapNodeRepository.findById(uuid)
     * .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
     * "Roadmap node not found with id: " + cleanId));
     * }
     * return roadmapNodeRepository.findBySlug(cleanId)
     * .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
     * "Roadmap node not found with slug: " + cleanId));
     * }
     */

    private StartMilestoneResponse buildStartResponse(MilestoneAttempt attempt, Skill skill) {
        return StartMilestoneResponse.builder()
                .attemptId(attempt.getId().toString())
                .skillId(skill.getId().toString())
                .skillSlug(skill.getSlug())
                .skillName(skill.getName())
                .nodeId(attempt.getNode() != null ? attempt.getNode().getId().toString() : null)
                .attemptNumber(attempt.getAttemptNumber())
                .totalQuestions(QUESTIONS_PER_ATTEMPT)
                .status(attempt.getStatus())
                .build();
    }

    private MilestoneQuestionDTO toQuestionDto(MilestoneAttemptQuestion maq) {
        MilestoneQuestion q = maq.getQuestion();
        return MilestoneQuestionDTO.builder()
                .questionId(q.getId().toString())
                .questionOrder(maq.getQuestionOrder())
                .questionText(q.getQuestionText())
                .options(q.getOptions() != null ? q.getOptions() : Collections.emptyMap())
                .selectedAnswer(maq.getSelectedAnswer())
                .build();
    }

    public UUID parseUuid(String idStr, String paramName) {
        if (!hasText(idStr)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, paramName + " is required");
        }
        UUID uuid = tryParseUuid(idStr.trim());
        if (uuid == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Invalid UUID format for " + paramName + ": " + idStr);
        }
        return uuid;
    }

    private String normalizeAnswer(String answer) {
        if (!hasText(answer)) {
            return null;
        }
        String trimmed = answer.trim().toUpperCase();
        if (!trimmed.matches("^[A-D]$")) { // regex
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "selectedAnswer must be 'A', 'B', 'C', or 'D'");
        }
        return trimmed;
    }

    private static boolean hasText(String value) {
        return value != null && !value.trim().isEmpty();
    }

    private static String firstNonBlank(String... values) {
        for (String value : values) {
            if (hasText(value)) {
                return value.trim();
            }
        }
        return null;
    }

    private static UUID tryParseUuid(String value) {
        try {
            return UUID.fromString(value);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
