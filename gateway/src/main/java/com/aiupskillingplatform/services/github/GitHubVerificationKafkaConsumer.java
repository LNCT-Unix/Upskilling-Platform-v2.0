package com.aiupskillingplatform.services.github;

import com.aiupskillingplatform.config.KafkaConfig.KafkaTopicConfig;
import com.aiupskillingplatform.dto.github.GitHubQuestionsGeneratedEvent;
import com.aiupskillingplatform.dto.github.GitHubVerificationCompletedEvent;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

import java.util.function.Consumer;

/**
 * Consumes {@code github.verification.questions.generated} and
 * {@code github.verification.completed} events emitted by the Node.js
 * {@code github-verification-service}.
 */
@Slf4j
@Component
public class GitHubVerificationKafkaConsumer {

    private final GitHubVerificationService gitHubVerificationService;
    private final ObjectMapper objectMapper;

    public GitHubVerificationKafkaConsumer(
            GitHubVerificationService gitHubVerificationService,
            ObjectProvider<ObjectMapper> objectMapperProvider
    ) {
        this.gitHubVerificationService = gitHubVerificationService;
        this.objectMapper = objectMapperProvider.getIfAvailable(
                () -> new ObjectMapper().findAndRegisterModules()
        );
    }

    @KafkaListener(
            topics = KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_QUESTIONS_GENERATED,
            groupId = "${spring.kafka.consumer.group-id:gateway-group}",
            containerFactory = "githubVerificationKafkaListenerContainerFactory"
    )
    public void onQuestionsGenerated(String rawMessage) {
        processMessage(
                KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_QUESTIONS_GENERATED,
                rawMessage,
                GitHubQuestionsGeneratedEvent.class,
                gitHubVerificationService::handleQuestionsGeneratedEvent
        );
    }

    @KafkaListener(
            topics = KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_COMPLETED,
            groupId = "${spring.kafka.consumer.group-id:gateway-group}",
            containerFactory = "githubVerificationKafkaListenerContainerFactory"
    )
    public void onGithubVerificationCompleted(String rawMessage) {
        processMessage(
                KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_COMPLETED,
                rawMessage,
                GitHubVerificationCompletedEvent.class,
                gitHubVerificationService::handleCompletedEvent
        );
    }

    private <T> void processMessage(String topic, String rawMessage, Class<T> eventType, Consumer<T> handler) {
        if (rawMessage == null || rawMessage.isBlank()) {
            log.warn("Received empty message on topic {}", topic);
            return;
        }
        try {
            T event = objectMapper.readValue(rawMessage, eventType);
            handler.accept(event);
        } catch (Exception ex) {
            log.error("Failed to process {} message: {}", topic, ex.getMessage(), ex);
        }
    }
}
