package com.aiupskillingplatform.services.assessment;

import com.aiupskillingplatform.dto.assessment.AnswerResultResponse;
import com.aiupskillingplatform.dto.assessment.AssessmentQuestionDTO;
import com.aiupskillingplatform.dto.assessment.AssessmentSkillDTO;
import com.aiupskillingplatform.dto.assessment.AssessmentStepResponse;
import com.aiupskillingplatform.dto.assessment.SubmitAnswerRequest;
import com.aiupskillingplatform.entities.Question;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.QuestionRepository;
import com.aiupskillingplatform.repositories.SkillRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.repositories.UserSkillMasteryRepository;
import com.aiupskillingplatform.services.skillUnlockQs.SkillQuestionService;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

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

    private final QuestionRepository questionRepository;
    private final SkillRepository skillRepository;
    private final UserRepository userRepository;
    private final UserSkillMasteryRepository masteryRepository;
    private final SkillQuestionService skillQuestionService;
    private final ObjectMapper objectMapper;

    // Starts assessment and returns initial question
    @Transactional(readOnly = true)
    public AssessmentStepResponse start(String trackName, String difficulty, Authentication auth) {
        
        //Load all the skills that will be questioned on using the function from the Track assesment skils map : 
        // getSkillsForTrack or throw exception
        List<String> slugs = getSkillsForTrack(trackName); //It tells if the request from teh frontend has a valid track
        //Authenticate the user (token validation)
        User user = currentUser(auth);
        return buildStep(slugs, 0, normalizeDifficulty(difficulty), user);
    }

    // Grades submitted answer and advances to next question
    @Transactional
    public AnswerResultResponse submitAnswer(String trackName, SubmitAnswerRequest req, Authentication auth) {
        List<String> slugs = getSkillsForTrack(trackName);
        User user = currentUser(auth);

        Question question = questionRepository.findById(req.getQuestionId())
                .orElseThrow(() -> notFound("Question not found"));

        Skill skill = questionRepository.findSkillsByQuestionId(question.getId()).stream()
                .findFirst()
                .orElseThrow(() -> notFound("Question is not linked to a skill"));

        int answeredIndex = slugs.indexOf(skill.getSlug());
        if (answeredIndex < 0)throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Question does not belong to this assessment");

        boolean correct = isCorrect(question, req.getSelectedAnswer());
        if (correct) {
            skillQuestionService.unlockSkill(user, skill);
        }

        String currentDifficulty = (req.getDifficulty() != null && !req.getDifficulty().isBlank())
                ? req.getDifficulty()
                : question.getDifficulty();

        AssessmentStepResponse next =
                buildStep(slugs, answeredIndex + 1, normalizeDifficulty(currentDifficulty, correct), user);

        return new AnswerResultResponse(correct, question.getCorrectAnswer(), question.getExplanation(), next);
    }

    // Builds step response for a given index in sequence
    private AssessmentStepResponse buildStep(List<String> slugs, int index, String difficulty, User user) {
        int total = slugs.size();
        /*index tracks the number of questions that have been assessed upon and total is the total skills/questions
        that will be assessed */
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

    // Retrieves list of skill slugs for track
    private List<String> getSkillsForTrack(String trackName) {
        List<String> slugs = TRACK_ASSESSMENT_SKILLS.get(trackName);
        if (slugs == null) throw notFound("Unknown track: " + trackName);
        return slugs;
    }

    // Resolves authenticated user from security context
    private User currentUser(Authentication auth) {
        return userRepository.findByEmail(auth.getName()).orElseThrow(() ->notFound("Email not found :("));
    }

    // Checks if selected answer matches correct answer
    private boolean isCorrect(Question q, String selected) {
        return q.getCorrectAnswer() != null
                && selected != null
                && q.getCorrectAnswer().trim().equalsIgnoreCase(selected.trim());
    }

    // Returns user's status for a skill
    private String statusFor(User user, Skill skill) {
        return masteryRepository.findByUserIdAndSkillId(user.getId(), skill.getId())
                .map(m -> m.getStatus() != null ? m.getStatus() : LOCKED)
                .orElse(LOCKED);
    }

    // Picks a question matching difficulty with fallback to any difficulty
    private Optional<Question> pickQuestion(Skill skill, String difficulty) {
        List<Question> pool = questionRepository.findBySkillIdAndDifficulty(skill.getId(), difficulty);
        if (pool.isEmpty()) pool = questionRepository.findBySkillId(skill.getId());
        if (pool.isEmpty()) return Optional.empty();
        return Optional.of(pool.get(ThreadLocalRandom.current().nextInt(pool.size())));
    }

    // Normalizes difficulty string to BEGINNER, MEDIUM, or HARD
    private String normalizeDifficulty(String difficulty) {
        return normalizeDifficulty(difficulty, null);
    }

    // Normalizes difficulty and steps it up on a correct answer or down on an incorrect answer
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

    // Parses JSON option data into key-value map
    private Object parseOptions(String optionData) {
        if (optionData == null || optionData.isBlank()) return Collections.emptyMap();
        try {
            return objectMapper.readValue(optionData, Object.class);
        } catch (Exception e) {
            return optionData;
        }
    }

    // Returns 404 response exception
    private ResponseStatusException notFound(String msg) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, msg);
    }
}
