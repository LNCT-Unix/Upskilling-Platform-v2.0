package com.aiupskillingplatform.services.github;

import com.aiupskillingplatform.config.KafkaConfig.KafkaTopicConfig;
import com.aiupskillingplatform.dto.github.GitHubVerificationCompletedEvent;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

/**
 * Consumes {@code github.verification.completed} events emitted by the Node.js
 * {@code github-verification-service} and delegates to {@link GitHubVerificationService}.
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
            topics = KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_COMPLETED,
            groupId = "${spring.kafka.consumer.group-id:gateway-group}",
            containerFactory = "githubVerificationKafkaListenerContainerFactory"
    )
    public void onGithubVerificationCompleted(String rawMessage) {
        if (rawMessage == null || rawMessage.isBlank()) {
            log.warn("Received empty message on topic {}", KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_COMPLETED);
            return;
        }
        try {
            GitHubVerificationCompletedEvent event =
                    objectMapper.readValue(rawMessage, GitHubVerificationCompletedEvent.class);
            gitHubVerificationService.handleCompletedEvent(event);
        } catch (Exception ex) {
            log.error("Failed to process {} message: {}",
                    KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_COMPLETED, ex.getMessage(), ex);
        }
    }
}
