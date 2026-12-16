package com.aiupskillingplatform.config.KafkaConfig;

import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;

@Configuration
public class KafkaTopicConfig {

    public static final String TOPIC_ROADMAP_REVISION_REQUESTED = "roadmap.revision.requested";
    public static final String TOPIC_ROADMAP_REVISION_COMPLETED = "roadmap.revision.completed";
    public static final String TOPIC_ROADMAP_REVISION_DLT = "roadmap.revision.requested.dlt";

    @Bean
    public NewTopic roadmapRevisionRequestedTopic() {
        return TopicBuilder.name(TOPIC_ROADMAP_REVISION_REQUESTED)
                .partitions(3)
                .replicas(1)
                .build();
    }

    @Bean
    public NewTopic roadmapRevisionCompletedTopic() {
        return TopicBuilder.name(TOPIC_ROADMAP_REVISION_COMPLETED)
                .partitions(3)
                .replicas(1)
                .build();
    }

    @Bean
    public NewTopic roadmapRevisionDltTopic() {
        return TopicBuilder.name(TOPIC_ROADMAP_REVISION_DLT)
                .partitions(3)
                .replicas(1)
                .build();
    }
}