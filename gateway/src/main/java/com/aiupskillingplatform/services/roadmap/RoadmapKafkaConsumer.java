package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.config.KafkaConfig.KafkaTopicConfig;
import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapCompletedEvent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class RoadmapKafkaConsumer {

    private final RoadmapRevisionStatusStore statusStore;

    @KafkaListener(
            topics = KafkaTopicConfig.TOPIC_ROADMAP_REVISION_COMPLETED,
            groupId = "${spring.kafka.consumer.group-id:gateway-group}"
    )
    public void onRevisionCompleted(RevisionRoadmapCompletedEvent event) {
        if (event == null) {
            log.warn("Received null revision completion event from Kafka");
            return;
        }
        log.info("Received revision completion event: requestId={}, userId={}, adaptationId={}, status={}",
                event.requestId(), event.userId(), event.adaptationId(), event.status());
        statusStore.markFromEvent(event);
    }
}
