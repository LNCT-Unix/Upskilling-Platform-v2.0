package com.aiupskillingplatform.services.assessment;

import com.aiupskillingplatform.dto.assessment.AnswerResultResponse;
import com.aiupskillingplatform.dto.assessment.AssessmentQuestionDTO;
import com.aiupskillingplatform.dto.assessment.AssessmentSkillDTO;
import com.aiupskillingplatform.dto.assessment.AssessmentStepResponse;
import com.aiupskillingplatform.dto.assessment.SubmitAnswerRequest;
import com.aiupskillingplatform.dto.dag.SkillGraphNodeDTO;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.repositories.*;
import com.aiupskillingplatform.services.dag.SkillGraphCacheService;
import com.aiupskillingplatform.services.mentor.LearningActivityService;
import com.aiupskillingplatform.services.skillUnlockQs.SkillQuestionService;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.ThreadLocalRandom;

@Service
@RequiredArgsConstructor
public class AssessmentService {

    private static final Map<String, List<String>> TRACK_ASSESSMENT_SKILLS = Map.of(
            "backend-development", List.of(
                    "variables-data-types", "classes-objects", "list-set-map",
                    "relational-database-concepts", "how-internet-works", "spring-framework-ioc",
                    "operators-expressions", "encapsulation", "hashmap-internals",
                    "sql-fundamentals", "client-server-architecture", "dependency-injection-spring-beans"));

    private static final String LOCKED = "LOCKED";
    private static final String STATUS_IN_PROGRESS = "IN_PROGRESS";
    private static final String STATUS_COMPLETED = "COMPLETED";

    private final QuestionRepository questionRepository;
    private final SkillRepository skillRepository;
    private final UserRepository userRepository;
    private final UserSkillMasteryRepository masteryRepository;
    private final TrackRepository trackRepository;
    private final MentorStudentLinkRepository mentorStudentLinkRepository;
    private final StudentTrackEnrollmentRepository enrollmentRepository;
    private final AssessmentAttemptRepository attemptRepository;
    private final AssessmentResponseRepository responseRepository;
    private final SkillGraphCacheService skillGraphCacheService;
    private final SkillQuestionService skillQuestionService;
    private final LearningActivityService learningActivityService;
    private final ObjectMapper objectMapper;

    // Starts assessment and returns initial question (reuses existing IN_PROGRESS attempt)
    @Transactional
    public AssessmentStepResponse start(String trackName, String difficulty, Authentication auth) {
        User user = currentUser(auth);
        Track track = resolveAndAuthorizeTrack(trackName, user);
        List<String> slugs = getSkillsForTrack(trackName, track);

        getOrCreateInProgressAttempt(user, track, slugs.size());

        return buildStep(slugs, 0, normalizeDifficulty(difficulty), user);
    }

    // Grades submitted answer, persists attempt response, and advances to next question
    @Transactional
    public AnswerResultResponse submitAnswer(String trackName, SubmitAnswerRequest req, Authentication auth) {
        User user = currentUser(auth);
        Track track = resolveAndAuthorizeTrack(trackName, user);
        List<String> slugs = getSkillsForTrack(trackName, track);

        Question question = questionRepository.findByIdAndActiveTrue(req.getQuestionId())
                .orElseThrow(() -> notFound("Question not found"));

        Skill skill = questionRepository.findSkillsByQuestionId(question.getId()).stream()
                .findFirst()
                .orElseThrow(() -> notFound("Question is not linked to a skill"));

        int answeredIndex = slugs.indexOf(skill.getSlug());
        if (answeredIndex < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Question does not belong to this assessment");
        }

        AssessmentAttempt attempt = getOrCreateInProgressAttempt(user, track, slugs.size());
        if (!STATUS_IN_PROGRESS.equalsIgnoreCase(attempt.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Assessment attempt is already " + attempt.getStatus());
        }

        if (responseRepository.findByAttemptIdAndQuestionId(attempt.getId(), question.getId()).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Question has already been answered in this attempt");
        }

        boolean correct = isCorrect(question, req.getSelectedAnswer());

        AssessmentResponse response = new AssessmentResponse();
        response.setAttempt(attempt);
        response.setQuestion(question);
        response.setQuestionOrder(answeredIndex + 1);
        response.setSelectedAnswer(req.getSelectedAnswer().trim());
        response.setIsCorrect(correct);
        response.setAnsweredAt(Instant.now());
        responseRepository.save(response);

        int totalQuestions = attempt.getTotalQuestions() != null && attempt.getTotalQuestions() > 0
                ? attempt.getTotalQuestions()
                : slugs.size();
        int answeredCount = (int) Math.min(totalQuestions, responseRepository.countByAttemptId(attempt.getId()));
        attempt.setTotalQuestions(totalQuestions);
        attempt.setAnsweredQuestions(answeredCount);

        if (correct) {
            skillQuestionService.unlockSkill(user, skill);
        }

        learningActivityService.recordActivity(
                user.getId(),
                skill.getTrack() != null ? skill.getTrack().getId() : null,
                skill.getId(),
                "ASSESSMENT_ANSWER",
                question.getId().toString()
        );

        String currentDifficulty = (req.getDifficulty() != null && !req.getDifficulty().isBlank())
                ? req.getDifficulty()
                : question.getDifficulty();

        AssessmentStepResponse next =
                buildStep(slugs, answeredIndex + 1, normalizeDifficulty(currentDifficulty, correct), user);

        if (next.isCompleted() || answeredCount >= totalQuestions) {
            attempt.setStatus(STATUS_COMPLETED);
            attempt.setCompletedAt(Instant.now());
        }
        attemptRepository.save(attempt);

        return new AnswerResultResponse(correct, question.getCorrectAnswer(), question.getExplanation(), next);
    }

    private Track resolveAndAuthorizeTrack(String trackName, User user) {
        Track track = trackRepository.findBySlug(trackName.trim())
                .orElseThrow(() -> notFound("Unknown track: " + trackName));

        if (track.getMentor() == null) {
            if (!track.isActive()) {
                throw notFound("Unknown track: " + trackName);
            }
            return track;
        }

        boolean isOwner = track.getMentor().getUser() != null
                && track.getMentor().getUser().getId().equals(user.getId());
        if (isOwner) {
            return track;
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
                    "You must be actively connected to this mentor to access this assessment"
            );
        }

        boolean enrolled = enrollmentRepository
                .findByStudentIdAndTrackId(user.getId(), track.getId())
                .map(e -> StudentTrackEnrollment.STATUS_ACTIVE.equalsIgnoreCase(e.getStatus()))
                .orElse(false);
        if (!enrolled) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You must be actively enrolled in this track to take this assessment"
            );
        }

        return track;
    }

    private AssessmentAttempt getOrCreateInProgressAttempt(User user, Track track, int totalQuestions) {
        Optional<AssessmentAttempt> existing = attemptRepository
                .findTopByUserIdAndTrackIdAndStatusOrderByStartedAtDesc(user.getId(), track.getId(), STATUS_IN_PROGRESS);
        if (existing.isPresent()) {
            return existing.get();
        }

        AssessmentAttempt attempt = new AssessmentAttempt();
        attempt.setUser(user);
        attempt.setTrack(track);
        attempt.setStatus(STATUS_IN_PROGRESS);
        attempt.setTotalQuestions(totalQuestions);
        attempt.setAnsweredQuestions(0);
        attempt.setStartedAt(Instant.now());

        try {
            return attemptRepository.saveAndFlush(attempt);
        } catch (DataIntegrityViolationException ex) {
            return attemptRepository
                    .findTopByUserIdAndTrackIdAndStatusOrderByStartedAtDesc(user.getId(), track.getId(), STATUS_IN_PROGRESS)
                    .orElseThrow(() -> ex);
        }
    }

    // Builds step response for a given index in sequence
    private AssessmentStepResponse buildStep(List<String> slugs, int index, String difficulty, User user) {
        int total = slugs.size();
        if (index >= total) {
            return new AssessmentStepResponse(total, total, total, true, null, null);
        }

        Skill currSkillToBeAssessed = skillRepository.findBySlugAndActiveTrue(slugs.get(index))
                .orElseThrow(() -> notFound("Skill not found: " + slugs.get(index)));

        Question question = pickQuestion(currSkillToBeAssessed, difficulty)
                .orElseThrow(() -> notFound("No questions available for skill: " + currSkillToBeAssessed.getSlug()));

        AssessmentSkillDTO skillDTO = new AssessmentSkillDTO(
                currSkillToBeAssessed.getId(), currSkillToBeAssessed.getName(), currSkillToBeAssessed.getSlug(),
                currSkillToBeAssessed.getCategory() != null ? currSkillToBeAssessed.getCategory().getName() : null,
                currSkillToBeAssessed.getCategory() != null ? currSkillToBeAssessed.getCategory().getId() : null,
                statusFor(user, currSkillToBeAssessed));

        AssessmentQuestionDTO questionDTO = new AssessmentQuestionDTO(
                question.getId(), question.getQuestionText(), question.getQuestionType(),
                parseOptions(question.getOptionData()), question.getDifficulty());

        return new AssessmentStepResponse(index, index + 1, total, false, skillDTO, questionDTO);
    }

    // Preserves hardcoded backend-development list; dynamically resolves mentor/custom tracks from DAG
    private List<String> getSkillsForTrack(String trackName, Track track) {
        List<String> hardcoded = TRACK_ASSESSMENT_SKILLS.get(trackName);
        if (hardcoded != null) {
            return hardcoded;
        }

        List<SkillGraphNodeDTO> orderedNodes = skillGraphCacheService.getTopologicalNodes(track.getId());
        List<String> slugs = new ArrayList<>();
        for (SkillGraphNodeDTO node : orderedNodes) {
            if (!questionRepository.findBySkillId(node.id()).isEmpty()) {
                slugs.add(node.slug());
            }
        }
        if (slugs.isEmpty()) {
            throw notFound("No active assessment questions available for track: " + trackName);
        }
        return slugs;
    }

    private User currentUser(Authentication auth) {
        return userRepository.findByEmail(auth.getName()).orElseThrow(() -> notFound("Email not found :("));
    }

    private boolean isCorrect(Question q, String selected) {
        return q.getCorrectAnswer() != null
                && selected != null
                && q.getCorrectAnswer().trim().equalsIgnoreCase(selected.trim());
    }

    private String statusFor(User user, Skill skill) {
        return masteryRepository.findByUserIdAndSkillId(user.getId(), skill.getId())
                .map(m -> m.getStatus() != null ? m.getStatus() : LOCKED)
                .orElse(LOCKED);
    }

    private Optional<Question> pickQuestion(Skill skill, String difficulty) {
        List<Question> pool = questionRepository.findBySkillIdAndDifficulty(skill.getId(), difficulty);
        if (pool.isEmpty()) pool = questionRepository.findBySkillId(skill.getId());
        if (pool.isEmpty()) return Optional.empty();
        return Optional.of(pool.get(ThreadLocalRandom.current().nextInt(pool.size())));
    }

    private String normalizeDifficulty(String difficulty) {
        return normalizeDifficulty(difficulty, null);
    }

    private String normalizeDifficulty(String difficulty, Boolean correct) {
        String normalized;
        if (difficulty == null || difficulty.isBlank()) {
            normalized = "BEGINNER";
        } else {
            normalized = switch (difficulty.trim().toUpperCase()) {
                case "BEGINNER", "EASY", "LOW" -> "BEGINNER";
                case "MEDIUM", "INTERMEDIATE", "MID" -> "MEDIUM";
                case "HARD", "ADVANCED", "DIFFICULT" -> "HARD";
                default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid difficulty");
            };
        }

        if (correct == null) return normalized;

        if (correct) {
            return switch (normalized) {
                case "BEGINNER" -> "MEDIUM";
                case "MEDIUM", "HARD" -> "HARD";
                default -> normalized;
            };
        }

        return switch (normalized) {
            case "HARD" -> "MEDIUM";
            case "MEDIUM", "BEGINNER" -> "BEGINNER";
            default -> normalized;
        };
    }

    private Object parseOptions(String optionData) {
        if (optionData == null || optionData.isBlank()) return Collections.emptyMap();
        try {
            return objectMapper.readValue(optionData, Object.class);
        } catch (Exception e) {
            return optionData;
        }
    }

    private ResponseStatusException notFound(String msg) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, msg);
    }
}
