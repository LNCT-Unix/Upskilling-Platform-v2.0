package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.config.KafkaConfig.KafkaTopicConfig;
import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapPayloadDTO;
import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapStatusResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class RoadmapKafkaProducer {

    private final KafkaTemplate<String, Object> kafkaTemplate;
    private final RoadmapRevisionStatusStore statusStore;

    public RevisionRoadmapStatusResponse publishRevisionRequest(RevisionRoadmapPayloadDTO payload) {
        if (payload.getRequestId() == null || payload.getRequestId().isBlank()) {
            payload.setRequestId(UUID.randomUUID().toString());
        }

        RevisionRoadmapStatusResponse queuedStatus = statusStore.markQueued(payload);

        kafkaTemplate.send(
                        KafkaTopicConfig.TOPIC_ROADMAP_REVISION_REQUESTED,
                        payload.getUserId(),
                        payload
                )
                .whenComplete((result, ex) -> {
                    if (ex != null) {
                        log.error("Failed to publish revision request {} for user {} attempt {}: {}",
                                payload.getRequestId(), payload.getUserId(), payload.getAttemptId(), ex.getMessage(), ex);
                    } else if (result != null) {
                        log.info("Published revision request {} for user {} to topic {} partition {} offset {}",
                                payload.getRequestId(),
                                payload.getUserId(),
                                result.getRecordMetadata().topic(),
                                result.getRecordMetadata().partition(),
                                result.getRecordMetadata().offset());
                    }
                });

        return queuedStatus;
    }
}
