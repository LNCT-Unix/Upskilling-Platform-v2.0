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
    public static final String TOPIC_GITHUB_VERIFICATION_REQUESTED = "github.verification.requested";
    public static final String TOPIC_GITHUB_VERIFICATION_QUESTIONS_GENERATED = "github.verification.questions.generated";
    public static final String TOPIC_GITHUB_VERIFICATION_SUBMISSION_REQUESTED = "github.verification.submission.requested";
    public static final String TOPIC_GITHUB_VERIFICATION_COMPLETED = "github.verification.completed";
    public static final String TOPIC_MENTOR_AI_REQUESTED = "mentor.ai.requested";
    public static final String TOPIC_MENTOR_AI_COMPLETED = "mentor.ai.completed";
    public static final String TOPIC_MENTOR_AI_DLT = "mentor.ai.requested.dlt";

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

    @Bean
    public NewTopic githubVerificationRequestedTopic() {
        return TopicBuilder.name(TOPIC_GITHUB_VERIFICATION_REQUESTED)
                .partitions(3)
                .replicas(1)
                .build();
    }

    @Bean
    public NewTopic githubVerificationQuestionsGeneratedTopic() {
        return TopicBuilder.name(TOPIC_GITHUB_VERIFICATION_QUESTIONS_GENERATED)
                .partitions(3)
                .replicas(1)
                .build();
    }

    @Bean
    public NewTopic githubVerificationSubmissionRequestedTopic() {
        return TopicBuilder.name(TOPIC_GITHUB_VERIFICATION_SUBMISSION_REQUESTED)
                .partitions(3)
                .replicas(1)
                .build();
    }

    @Bean
    public NewTopic githubVerificationCompletedTopic() {
        return TopicBuilder.name(TOPIC_GITHUB_VERIFICATION_COMPLETED)
                .partitions(3)
                .replicas(1)
                .build();
    }

    @Bean
    public NewTopic mentorAiRequestedTopic() {
        return TopicBuilder.name(TOPIC_MENTOR_AI_REQUESTED)
                .partitions(3)
                .replicas(1)
                .build();
    }

    @Bean
    public NewTopic mentorAiCompletedTopic() {
        return TopicBuilder.name(TOPIC_MENTOR_AI_COMPLETED)
                .partitions(3)
                .replicas(1)
                .build();
    }

    @Bean
    public NewTopic mentorAiDltTopic() {
        return TopicBuilder.name(TOPIC_MENTOR_AI_DLT)
                .partitions(3)
                .replicas(1)
                .build();
    }
}