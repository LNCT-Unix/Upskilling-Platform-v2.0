package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.config.KafkaConfig.KafkaTopicConfig;
import com.aiupskillingplatform.controllers.roadmap.RevisionRoadmapsController;
import com.aiupskillingplatform.dto.revisionroadmaps.GenerateRevisionRoadmapRequest;
import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapStatusResponse;
import com.aiupskillingplatform.entities.MilestoneAttempt;
import com.aiupskillingplatform.entities.MilestoneAttemptQuestion;
import com.aiupskillingplatform.entities.MilestoneQuestion;
import com.aiupskillingplatform.entities.RoadmapNode;
import com.aiupskillingplatform.entities.RoadmapStep;
import com.aiupskillingplatform.entities.RoadmapTopic;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.MilestoneAttemptQuestionRepository;
import com.aiupskillingplatform.repositories.MilestoneAttemptRepository;
import com.aiupskillingplatform.repositories.RoadmapResourceRepository;
import com.aiupskillingplatform.repositories.RoadmapStepRepository;
import com.aiupskillingplatform.repositories.RoadmapTopicRepository;
import com.aiupskillingplatform.repositories.SkillRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.services.milestone.MilestoneService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.ConsumerRecords;
import org.apache.kafka.clients.producer.Producer;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.kafka.autoconfigure.KafkaAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.test.EmbeddedKafkaBroker;
import org.springframework.kafka.test.context.EmbeddedKafka;
import org.springframework.kafka.test.utils.KafkaTestUtils;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(
        classes = {
                KafkaAutoConfiguration.class,
                KafkaTopicConfig.class,
                RoadmapKafkaProducer.class,
                RoadmapKafkaConsumer.class,
                RoadmapRevisionStatusStore.class,
                RevisionRoadmapsService.class,
                RevisionRoadmapsController.class
        },
        properties = {
                "spring.kafka.bootstrap-servers=${spring.embedded.kafka.brokers}",
                "spring.kafka.consumer.group-id=gateway-integration-test-group",
                "spring.kafka.consumer.auto-offset-reset=earliest"
        }
)
@EmbeddedKafka(
        partitions = 1,
        topics = {
                KafkaTopicConfig.TOPIC_ROADMAP_REVISION_REQUESTED,
                KafkaTopicConfig.TOPIC_ROADMAP_REVISION_COMPLETED,
                KafkaTopicConfig.TOPIC_ROADMAP_REVISION_DLT
        }
)
class RevisionRoadmapsKafkaIntegrationTest {

    @Autowired
    private EmbeddedKafkaBroker embeddedKafkaBroker;

    @Autowired
    private RevisionRoadmapsController controller;

    @Autowired
    private RevisionRoadmapsService revisionRoadmapsService;

    @Autowired
    private RoadmapRevisionStatusStore statusStore;

    @MockitoBean
    private RevisionRoadmapsClient revisionRoadmapsClient;

    @MockitoBean
    private MilestoneAttemptRepository milestoneAttemptRepository;

    @MockitoBean
    private MilestoneAttemptQuestionRepository milestoneAttemptQuestionRepository;

    @MockitoBean
    private SkillRepository skillRepository;

    @MockitoBean
    private RoadmapStepRepository roadmapStepRepository;

    @MockitoBean
    private RoadmapTopicRepository roadmapTopicRepository;

    @MockitoBean
    private RoadmapResourceRepository roadmapResourceRepository;

    @MockitoBean
    private UserRepository userRepository;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    private Consumer<String, String> rawConsumer;
    private Producer<String, String> rawProducer;

    @AfterEach
    void tearDownKafkaClients() {
        if (rawConsumer != null) {
            rawConsumer.close();
            rawConsumer = null;
        }
        if (rawProducer != null) {
            rawProducer.close();
            rawProducer = null;
        }
    }

    @Test
    void milestoneFailedEndpoint_PublishesToKafkaAndConsumesCompletionEvent() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID skillId = UUID.randomUUID();
        UUID attemptId = UUID.randomUUID();
        String requestId = "req-" + UUID.randomUUID();

        User user = new User();
        user.setId(userId);
        user.setEmail("learner@example.com");
        user.setFullName("Learner");

        Skill skill = new Skill();
        skill.setId(skillId);
        skill.setSlug("spring-boot-rest");
        skill.setName("Spring Boot REST");

        MilestoneAttempt attempt = new MilestoneAttempt();
        attempt.setId(attemptId);
        attempt.setUser(user);
        attempt.setSkill(skill);
        attempt.setStatus(MilestoneService.STATUS_COMPLETED);
        attempt.setScore(3);

        RoadmapNode node = new RoadmapNode();
        node.setTitle("HTTP Controllers");

        MilestoneQuestion question = new MilestoneQuestion();
        question.setQuestionText("Which status code means resource created?");
        question.setExplanation("201 Created");
        question.setDifficulty("EASY");
        question.setNode(node);

        MilestoneAttemptQuestion maq = new MilestoneAttemptQuestion();
        maq.setQuestion(question);
        maq.setIsCorrect(false);

        RoadmapStep step = new RoadmapStep();
        step.setId(10);
        step.setTitle("Spring Boot REST");

        RoadmapTopic topic = new RoadmapTopic();
        topic.setId("10-0");
        topic.setName("REST Controllers");
        topic.setPoints(List.of("@RestController", "@PostMapping"));

        when(userRepository.findByEmail("learner@example.com")).thenReturn(Optional.of(user));
        when(milestoneAttemptRepository.findById(attemptId)).thenReturn(Optional.of(attempt));
        when(milestoneAttemptQuestionRepository.findByAttemptIdOrderByQuestionOrderAsc(attemptId))
                .thenReturn(List.of(maq));
        when(roadmapStepRepository.findFirstByTitleIgnoreCase("Spring Boot REST")).thenReturn(Optional.of(step));
        when(roadmapTopicRepository.findByStepIdOrderByOrderAsc(10)).thenReturn(List.of(topic));
        when(roadmapResourceRepository.findByTopicId("10-0")).thenReturn(List.of());

        // Raw consumer simulates Node.js revision-roadmap-service reading from Kafka
        Map<String, Object> consumerProps = KafkaTestUtils.consumerProps(
                embeddedKafkaBroker,
                "node-roadmap-service-sim-" + UUID.randomUUID(),
                true
        );
        consumerProps.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        rawConsumer = new DefaultKafkaConsumerFactory<>(
                consumerProps,
                new StringDeserializer(),
                new StringDeserializer()
        ).createConsumer();
        embeddedKafkaBroker.consumeFromAnEmbeddedTopic(rawConsumer, KafkaTopicConfig.TOPIC_ROADMAP_REVISION_REQUESTED);

        MockMvc mockMvc = MockMvcBuilders.standaloneSetup(controller).build();
        Authentication auth = new UsernamePasswordAuthenticationToken("learner@example.com", null, List.of());

        MvcResult postResult = mockMvc.perform(post("/api/revision-roadmaps/milestone-failed")
                        .principal(auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                GenerateRevisionRoadmapRequest.builder()
                                        .attemptId(attemptId.toString())
                                        .requestId(requestId)
                                        .build()
                        )))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.status").value("QUEUED"))
                .andExpect(jsonPath("$.requestId").value(requestId))
                .andExpect(jsonPath("$.attemptId").value(attemptId.toString()))
                .andExpect(jsonPath("$.skillSlug").value("spring-boot-rest"))
                .andReturn();

        RevisionRoadmapStatusResponse queued = objectMapper.readValue(
                postResult.getResponse().getContentAsString(),
                RevisionRoadmapStatusResponse.class
        );
        assertEquals("QUEUED", queued.status());

        // Verify the exact message published on Kafka topic (as Node.js would read it)
        ConsumerRecord<String, String> received = awaitRecordByKey(
                rawConsumer,
                KafkaTopicConfig.TOPIC_ROADMAP_REVISION_REQUESTED,
                userId.toString()
        );
        assertEquals(userId.toString(), received.key());
        assertNull(received.headers().lastHeader("__TypeId__"),
                "Spring Java type headers must be disabled for Node.js consumers");

        JsonNode payloadJson = objectMapper.readTree(received.value());
        assertEquals(userId.toString(), payloadJson.get("userId").asText());
        assertEquals(attemptId.toString(), payloadJson.get("attemptId").asText());
        assertEquals(requestId, payloadJson.get("requestId").asText());
        assertEquals("spring-boot-rest", payloadJson.get("skillSlug").asText());
        assertEquals(3, payloadJson.get("score").asInt());
        assertEquals(1, payloadJson.get("wrongQuestions").size());
        assertEquals("Which status code means resource created?",
                payloadJson.get("wrongQuestions").get(0).get("questionText").asText());
        assertEquals(1, payloadJson.get("existingTopics").size());

        // Simulate Node.js revision-roadmap-service publishing raw JSON completion event back to Kafka
        Map<String, Object> producerProps = KafkaTestUtils.producerProps(embeddedKafkaBroker);
        rawProducer = new DefaultKafkaProducerFactory<>(
                producerProps,
                new StringSerializer(),
                new StringSerializer()
        ).createProducer();

        String completionJson = objectMapper.writeValueAsString(Map.of(
                "requestId", requestId,
                "userId", userId.toString(),
                "attemptId", attemptId.toString(),
                "skillId", skillId.toString(),
                "skillSlug", "spring-boot-rest",
                "adaptationId", "67b000000000000000000001",
                "status", "COMPLETED"
        ));
        rawProducer.send(new ProducerRecord<>(
                KafkaTopicConfig.TOPIC_ROADMAP_REVISION_COMPLETED,
                userId.toString(),
                completionJson
        )).get();

        // Poll status endpoint until RoadmapKafkaConsumer processes the completion event
        long deadline = System.currentTimeMillis() + 10_000;
        RevisionRoadmapStatusResponse currentStatus = statusStore.getStatus(requestId, userId);
        while ("QUEUED".equals(currentStatus.status()) && System.currentTimeMillis() < deadline) {
            Thread.sleep(100);
            currentStatus = statusStore.getStatus(requestId, userId);
        }

        mockMvc.perform(get("/api/revision-roadmaps/status/{requestId}", requestId).principal(auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.adaptationId").value("67b000000000000000000001"));
    }

    @Test
    void generateOnMilestoneFailure_PublishesNonBlockingKafkaMessage() {
        UUID userId = UUID.randomUUID();
        UUID skillId = UUID.randomUUID();
        UUID attemptId = UUID.randomUUID();

        User user = new User();
        user.setId(userId);
        user.setEmail("auto@example.com");

        Skill skill = new Skill();
        skill.setId(skillId);
        skill.setSlug("java-collections");
        skill.setName("Java Collections");

        MilestoneAttempt attempt = new MilestoneAttempt();
        attempt.setId(attemptId);
        attempt.setUser(user);
        attempt.setSkill(skill);

        when(roadmapStepRepository.findFirstByTitleIgnoreCase("Java Collections")).thenReturn(Optional.empty());
        when(roadmapStepRepository.findAllByOrderByIdAsc()).thenReturn(List.of());

        Map<String, Object> consumerProps = KafkaTestUtils.consumerProps(
                embeddedKafkaBroker,
                "node-roadmap-auto-sim-" + UUID.randomUUID(),
                true
        );
        consumerProps.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        rawConsumer = new DefaultKafkaConsumerFactory<>(
                consumerProps,
                new StringDeserializer(),
                new StringDeserializer()
        ).createConsumer();
        embeddedKafkaBroker.consumeFromAnEmbeddedTopic(rawConsumer, KafkaTopicConfig.TOPIC_ROADMAP_REVISION_REQUESTED);

        revisionRoadmapsService.generateOnMilestoneFailure(user, attempt, List.of(), 2, 8);

        ConsumerRecord<String, String> received = awaitRecordByKey(
                rawConsumer,
                KafkaTopicConfig.TOPIC_ROADMAP_REVISION_REQUESTED,
                userId.toString()
        );
        assertEquals(userId.toString(), received.key());
        assertTrue(received.value().contains("\"skillSlug\":\"java-collections\""));
        assertTrue(received.value().contains("\"attemptId\":\"" + attemptId + "\""));
    }

    private ConsumerRecord<String, String> awaitRecordByKey(
            Consumer<String, String> consumer,
            String topic,
            String expectedKey
    ) {
        long deadline = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < deadline) {
            ConsumerRecords<String, String> records = KafkaTestUtils.getRecords(consumer, Duration.ofMillis(500));
            for (ConsumerRecord<String, String> record : records.records(topic)) {
                if (expectedKey.equals(record.key())) {
                    return record;
                }
            }
        }
        fail("Timed out waiting for Kafka record with key " + expectedKey + " on topic " + topic);
        return null;
    }
}
