package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.config.KafkaConfig.KafkaTopicConfig;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class MentorAiKafkaProducer {

    private final KafkaTemplate<String, Object> kafkaTemplate;

    public void publishJob(UUID jobId, Map<String, Object> payload) {
        kafkaTemplate.send(KafkaTopicConfig.TOPIC_MENTOR_AI_REQUESTED, jobId.toString(), payload)
                .whenComplete((result, ex) -> {
                    if (ex != null) {
                        log.error("Failed to publish mentor AI job {}: {}", jobId, ex.getMessage(), ex);
                    } else if (result != null) {
                        log.info("Published mentor AI job {} to {} partition {} offset {}",
                                jobId,
                                result.getRecordMetadata().topic(),
                                result.getRecordMetadata().partition(),
                                result.getRecordMetadata().offset());
                    }
                });
    }
}
