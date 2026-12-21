package com.aiupskillingplatform.services.github;

import com.aiupskillingplatform.config.KafkaConfig.KafkaTopicConfig;
import com.aiupskillingplatform.dto.github.GitHubSubmissionRequestEvent;
import com.aiupskillingplatform.dto.github.GitHubVerificationRequestEvent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;

/**
 * Produces GitHub verification request and answer submission events to Kafka
 * for the Node.js {@code github-verification-service}.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GitHubVerificationKafkaProducer {

    private final KafkaTemplate<String, Object> kafkaTemplate;

    public void sendVerificationRequest(GitHubVerificationRequestEvent event) {
        send(
                KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_REQUESTED,
                event.userId(),
                event,
                "verification request " + event.requestId()
        );
    }

    public void sendSubmissionRequest(GitHubSubmissionRequestEvent event) {
        send(
                KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_SUBMISSION_REQUESTED,
                event.userId(),
                event,
                "submission request " + event.submissionId() + " for session " + event.sessionId()
        );
    }

    private void send(String topic, String key, Object payload, String description) {
        kafkaTemplate.send(topic, key, payload)
                .whenComplete((result, ex) -> {
                    if (ex != null) {
                        log.error("Failed to publish {} to topic {}: {}", description, topic, ex.getMessage(), ex);
                    } else if (result != null) {
                        log.info("Published {} to topic {} partition {} offset {}",
                                description,
                                topic,
                                result.getRecordMetadata().partition(),
                                result.getRecordMetadata().offset());
                    }
                });
    }
}
