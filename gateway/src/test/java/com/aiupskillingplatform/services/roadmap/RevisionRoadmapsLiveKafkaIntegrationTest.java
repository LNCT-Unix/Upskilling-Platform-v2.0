package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.config.KafkaConfig.KafkaTopicConfig;
import com.aiupskillingplatform.controllers.roadmap.RevisionRoadmapsController;
import com.aiupskillingplatform.dto.revisionroadmaps.GenerateRevisionRoadmapRequest;
import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapStatusResponse;
import com.aiupskillingplatform.entities.MilestoneAttempt;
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
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIf;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.kafka.autoconfigure.KafkaAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.net.InetSocketAddress;
import java.net.Socket;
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

@EnabledIf("isLiveKafkaReachable")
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
                "spring.kafka.bootstrap-servers=localhost:9092",
                "spring.kafka.consumer.group-id=gateway-live-docker-test-group",
                "spring.kafka.consumer.auto-offset-reset=earliest"
        }
)
class RevisionRoadmapsLiveKafkaIntegrationTest {

    static boolean isLiveKafkaReachable() {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress("localhost", 9092), 1000);
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    @Autowired
    private RevisionRoadmapsController controller;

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
    void cleanup() {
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
    void roundTripWithDockerKafkaBroker() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID skillId = UUID.randomUUID();
        UUID attemptId = UUID.randomUUID();
        String requestId = "docker-req-" + UUID.randomUUID();

        User user = new User();
        user.setId(userId);
        user.setEmail("docker-test@example.com");

        Skill skill = new Skill();
        skill.setId(skillId);
        skill.setSlug("spring-boot-rest");
        skill.setName("Spring Boot REST");

        MilestoneAttempt attempt = new MilestoneAttempt();
        attempt.setId(attemptId);
        attempt.setUser(user);
        attempt.setSkill(skill);
        attempt.setStatus(MilestoneService.STATUS_COMPLETED);
        attempt.setScore(2);

        when(userRepository.findByEmail("docker-test@example.com")).thenReturn(Optional.of(user));
        when(milestoneAttemptRepository.findById(attemptId)).thenReturn(Optional.of(attempt));
        when(milestoneAttemptQuestionRepository.findByAttemptIdOrderByQuestionOrderAsc(attemptId))
                .thenReturn(List.of());
        when(roadmapStepRepository.findFirstByTitleIgnoreCase("Spring Boot REST")).thenReturn(Optional.empty());
        when(roadmapStepRepository.findAllByOrderByIdAsc()).thenReturn(List.of());

        rawConsumer = new DefaultKafkaConsumerFactory<>(
                Map.of(
                        ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, "localhost:9092",
                        ConsumerConfig.GROUP_ID_CONFIG, "docker-verifier-" + UUID.randomUUID(),
                        ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest"
                ),
                new StringDeserializer(),
                new StringDeserializer()
        ).createConsumer();
        rawConsumer.subscribe(List.of(KafkaTopicConfig.TOPIC_ROADMAP_REVISION_REQUESTED));

        MockMvc mockMvc = MockMvcBuilders.standaloneSetup(controller).build();
        Authentication auth = new UsernamePasswordAuthenticationToken("docker-test@example.com", null, List.of());

        mockMvc.perform(post("/api/revision-roadmaps/milestone-failed")
                        .principal(auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                GenerateRevisionRoadmapRequest.builder()
                                        .attemptId(attemptId.toString())
                                        .requestId(requestId)
                                        .build()
                        )))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("QUEUED"))
                .andExpect(jsonPath("$.requestId").value(requestId));

        ConsumerRecord<String, String> record = awaitRecordByKey(
                rawConsumer,
                KafkaTopicConfig.TOPIC_ROADMAP_REVISION_REQUESTED,
                userId.toString()
        );
        assertNull(record.headers().lastHeader("__TypeId__"));
        JsonNode payload = objectMapper.readTree(record.value());
        assertEquals(requestId, payload.get("requestId").asText());
        assertEquals("spring-boot-rest", payload.get("skillSlug").asText());

        rawProducer = new DefaultKafkaProducerFactory<>(
                Map.of(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, "localhost:9092"),
                new StringSerializer(),
                new StringSerializer()
        ).createProducer();

        String completedJson = objectMapper.writeValueAsString(Map.of(
                "requestId", requestId,
                "userId", userId.toString(),
                "attemptId", attemptId.toString(),
                "skillId", skillId.toString(),
                "skillSlug", "spring-boot-rest",
                "adaptationId", "67b000000000000000000099",
                "status", "COMPLETED"
        ));
        rawProducer.send(new ProducerRecord<>(
                KafkaTopicConfig.TOPIC_ROADMAP_REVISION_COMPLETED,
                userId.toString(),
                completedJson
        )).get();

        long deadline = System.currentTimeMillis() + 15_000;
        RevisionRoadmapStatusResponse current = statusStore.getStatus(requestId, userId);
        while ("QUEUED".equals(current.status()) && System.currentTimeMillis() < deadline) {
            Thread.sleep(100);
            current = statusStore.getStatus(requestId, userId);
        }

        mockMvc.perform(get("/api/revision-roadmaps/status/{requestId}", requestId).principal(auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.adaptationId").value("67b000000000000000000099"));
    }

    private ConsumerRecord<String, String> awaitRecordByKey(
            Consumer<String, String> consumer,
            String topic,
            String expectedKey
    ) {
        long deadline = System.currentTimeMillis() + 15_000;
        while (System.currentTimeMillis() < deadline) {
            ConsumerRecords<String, String> records = consumer.poll(Duration.ofMillis(500));
            for (ConsumerRecord<String, String> record : records.records(topic)) {
                if (expectedKey.equals(record.key())) {
                    return record;
                }
            }
        }
        fail("Timed out waiting for live Docker Kafka record with key " + expectedKey);
        return null;
    }
}
