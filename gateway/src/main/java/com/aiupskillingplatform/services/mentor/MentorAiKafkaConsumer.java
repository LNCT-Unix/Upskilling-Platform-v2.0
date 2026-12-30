package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.config.KafkaConfig.KafkaTopicConfig;
import com.aiupskillingplatform.dto.mentor.MentorAiCompletedEvent;
import com.aiupskillingplatform.entities.MentorAiJob;
import com.aiupskillingplatform.entities.Question;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.repositories.MentorAiJobRepository;
import com.aiupskillingplatform.repositories.QuestionRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class MentorAiKafkaConsumer {

    private final MentorAiJobRepository mentorAiJobRepository;
    private final QuestionRepository questionRepository;
    private final ObjectMapper objectMapper;

    @KafkaListener(
            topics = KafkaTopicConfig.TOPIC_MENTOR_AI_COMPLETED,
            groupId = "${spring.kafka.consumer.group-id:gateway-group}",
            containerFactory = "mentorAiKafkaListenerContainerFactory"
    )
    @Transactional
    public void onMentorAiCompletedMessage(String rawMessage) {
        if (rawMessage == null || rawMessage.isBlank()) {
            log.warn("Received empty mentor AI completion message");
            return;
        }
        try {
            MentorAiCompletedEvent event = objectMapper.readValue(rawMessage, MentorAiCompletedEvent.class);
            onMentorAiCompleted(event);
        } catch (Exception ex) {
            log.error("Failed to parse mentor AI completion event: {}", ex.getMessage(), ex);
        }
    }

    @Transactional
    public void onMentorAiCompleted(MentorAiCompletedEvent event) {
        if (event == null || event.jobId() == null || event.jobId().isBlank()) {
            log.warn("Received invalid mentor AI completion event: {}", event);
            return;
        }

        UUID jobId;
        try {
            jobId = UUID.fromString(event.jobId().trim());
        } catch (IllegalArgumentException ex) {
            log.warn("Invalid jobId in mentor AI completion event: {}", event.jobId());
            return;
        }

        String newStatus = "FAILED".equalsIgnoreCase(event.status())
                ? MentorAiJob.STATUS_FAILED
                : MentorAiJob.STATUS_COMPLETED;

        String draftJson = serializeJson(event.draftPayload());
        Instant now = Instant.now();

        int updated = mentorAiJobRepository.completeIfPending(
                jobId,
                newStatus,
                draftJson,
                event.errorMessage(),
                now,
                now
        );

        if (updated == 0) {
            log.info("Ignoring duplicate or already-finalized mentor AI completion event for jobId={}", jobId);
            return;
        }

        if (!MentorAiJob.STATUS_COMPLETED.equals(newStatus) || event.draftPayload() == null) {
            return;
        }

        MentorAiJob job = mentorAiJobRepository.findById(jobId).orElse(null);
        if (job == null || job.getSkill() == null) {
            return;
        }

        if (MentorAiJob.TYPE_ASSESSMENTS.equals(job.getJobType())) {
            persistDraftQuestions(job, event.draftPayload());
        }
    }

    private void persistDraftQuestions(MentorAiJob job, JsonNode payload) {
        JsonNode questionsNode = payload.get("questions");
        if (questionsNode == null || !questionsNode.isArray()) {
            return;
        }

        Skill skill = job.getSkill();
        for (JsonNode item : questionsNode) {
            String questionText = textOrNull(item.get("questionText"));
            String correctAnswer = textOrNull(item.get("correctAnswer"));
            JsonNode optionsNode = item.get("options");
            if (questionText == null || correctAnswer == null || optionsNode == null) {
                continue;
            }

            Question question = new Question();
            question.setQuestionText(questionText);
            String qType = textOrNull(item.get("questionType"));
            question.setQuestionType(qType != null ? qType : "MCQ");
            question.setOptionData(serializeJson(optionsNode));
            question.setCorrectAnswer(correctAnswer);
            question.setExplanation(textOrNull(item.get("explanation")));
            String difficulty = textOrNull(item.get("difficulty"));
            question.setDifficulty(difficulty != null ? difficulty : "BEGINNER");
            double diffParam = item.hasNonNull("difficultyParameter")
                    ? item.get("difficultyParameter").asDouble(0.0)
                    : 0.0;
            question.setDifficultyParameter(diffParam);
            question.setActive(false);
            question.setSkills(Set.of(skill));
            questionRepository.save(question);
        }
    }

    private String serializeJson(JsonNode node) {
        if (node == null || node.isNull()) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(node);
        } catch (Exception ex) {
            log.warn("Failed to serialize JSON node: {}", ex.getMessage());
            return null;
        }
    }

    private String textOrNull(JsonNode node) {
        if (node == null || node.isNull()) {
            return null;
        }
        String text = node.asText();
        return text != null && !text.isBlank() ? text.trim() : null;
    }
}
