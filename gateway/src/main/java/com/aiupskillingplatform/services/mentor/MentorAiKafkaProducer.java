package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.config.KafkaConfig.KafkaTopicConfig;
import com.aiupskillingplatform.repositories.MentorAiJobRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class MentorAiKafkaProducer {

    private final KafkaTemplate<String, Object> kafkaTemplate;
    private final MentorAiJobRepository mentorAiJobRepository;
    private final PlatformTransactionManager transactionManager;

    public void publishJob(UUID jobId, Map<String, Object> payload) {
        try {
            kafkaTemplate.send(KafkaTopicConfig.TOPIC_MENTOR_AI_REQUESTED, jobId.toString(), payload)
                    .whenComplete((result, ex) -> {
                        if (ex != null) {
                            log.error("Failed to publish mentor AI job {}: {}", jobId, ex.getMessage(), ex);
                            markJobFailed(jobId, "Failed to enqueue AI job: " + ex.getMessage());
                        } else if (result != null) {
                            log.info("Published mentor AI job {} to {} partition {} offset {}",
                                    jobId,
                                    result.getRecordMetadata().topic(),
                                    result.getRecordMetadata().partition(),
                                    result.getRecordMetadata().offset());
                        }
                    });
        } catch (RuntimeException ex) {
            log.error("Failed to publish mentor AI job {}: {}", jobId, ex.getMessage(), ex);
            markJobFailed(jobId, "Failed to enqueue AI job: " + ex.getMessage());
        }
    }

    private void markJobFailed(UUID jobId, String errorMessage) {
        try {
            Instant now = Instant.now();
            new TransactionTemplate(transactionManager).executeWithoutResult(status ->
                    mentorAiJobRepository.failIfPending(jobId, errorMessage, now, now)
            );
        } catch (Exception updateEx) {
            log.error("Failed to mark mentor AI job {} as FAILED: {}", jobId, updateEx.getMessage(), updateEx);
        }
    }
}
