package com.aiupskillingplatform.services.github;

import com.aiupskillingplatform.config.KafkaConfig.GitHubVerificationKafkaConfig;
import com.aiupskillingplatform.config.KafkaConfig.KafkaTopicConfig;
import com.aiupskillingplatform.controllers.github.GitHubExceptionHandler;
import com.aiupskillingplatform.controllers.github.GitHubVerificationController;
import com.aiupskillingplatform.dto.github.GitHubVerificationStatusResponse;
import com.aiupskillingplatform.dto.github.StartGitHubVerificationRequest;
import com.aiupskillingplatform.dto.github.SubmitGitHubVerificationRequest;
import com.aiupskillingplatform.entities.GitHubRepository;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.Track;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.entities.UserSkillMastery;
import com.aiupskillingplatform.repositories.GitHubRepositoryRepository;
import com.aiupskillingplatform.repositories.SkillRepository;
import com.aiupskillingplatform.repositories.TrackRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.repositories.UserSkillMasteryRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.kafka.clients.producer.Producer;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.serialization.StringSerializer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.kafka.autoconfigure.KafkaAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.test.EmbeddedKafkaBroker;
import org.springframework.kafka.test.context.EmbeddedKafka;
import org.springframework.kafka.test.utils.KafkaTestUtils;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(
        classes = {
                KafkaAutoConfiguration.class,
                KafkaTopicConfig.class,
                GitHubVerificationKafkaConfig.class,
                GitHubVerificationKafkaConsumer.class,
                GitHubVerificationStatusStore.class,
                GitHubVerificationService.class,
                GitHubVerificationController.class
        },
        properties = {
                "spring.kafka.bootstrap-servers=${spring.embedded.kafka.brokers}",
                "spring.kafka.consumer.group-id=github-verify-integration-test-group",
                "spring.kafka.consumer.auto-offset-reset=earliest"
        }
)
@EmbeddedKafka(
        partitions = 1,
        topics = {
                KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_COMPLETED
        }
)
class GitHubVerificationKafkaIntegrationTest {

    @Autowired
    private EmbeddedKafkaBroker embeddedKafkaBroker;

    @Autowired
    private GitHubVerificationController controller;

    @Autowired
    private GitHubVerificationStatusStore statusStore;

    @MockitoBean
    private GitHubVerificationClient verificationClient;

    @MockitoBean
    private GitHubRepositoryRepository gitHubRepositoryRepository;

    @MockitoBean
    private TrackRepository trackRepository;

    @MockitoBean
    private SkillRepository skillRepository;

    @MockitoBean
    private UserRepository userRepository;

    @MockitoBean
    private UserSkillMasteryRepository masteryRepository;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    private Producer<String, String> rawProducer;

    @AfterEach
    void tearDown() {
        if (rawProducer != null) {
            rawProducer.close();
            rawProducer = null;
        }
    }

    @Test
    void startSubmitAndConsumeKafkaCompletionEvent_UpdatesSkillMasteryIdempotently() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID trackId = UUID.randomUUID();
        UUID skillId = UUID.randomUUID();
        String sessionId = "67a1b2c3d4e5f67890123456";
        String eventId = "evt-" + UUID.randomUUID();

        User user = new User();
        user.setId(userId);
        user.setEmail("learner@example.com");
        user.setFullName("Learner");

        Track track = new Track();
        track.setId(trackId);
        track.setSlug("backend-development");
        track.setActive(true);

        GitHubRepository linkedRepo = new GitHubRepository();
        linkedRepo.setUser(user);
        linkedRepo.setTrack(track);
        linkedRepo.setRepoUrl("https://github.com/developit/mitt");

        Skill skill = new Skill();
        skill.setId(skillId);
        skill.setSlug("spring-boot-rest");
        skill.setName("Spring Boot REST");
        skill.setActive(true);

        when(userRepository.findByEmail("learner@example.com")).thenReturn(Optional.of(user));
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(trackRepository.findBySlugAndActiveTrue("backend-development")).thenReturn(Optional.of(track));
        when(gitHubRepositoryRepository.findByUserIdAndTrackId(userId, trackId)).thenReturn(Optional.of(linkedRepo));
        when(skillRepository.findBySlugAndActiveTrue("spring-boot-rest")).thenReturn(Optional.of(skill));
        when(masteryRepository.findByUserIdAndSkillId(userId, skillId)).thenReturn(Optional.empty());
        when(masteryRepository.save(any(UserSkillMastery.class))).thenAnswer(inv -> inv.getArgument(0));

        String startUpstreamJson = objectMapper.writeValueAsString(Map.of(
                "success", true,
                "sessionId", sessionId,
                "status", "PENDING_QUIZ",
                "questions", List.of(Map.of("id", "q1", "question", "Q1?", "type", "mcq"))
        ));
        when(verificationClient.startVerification(userId.toString(), "https://github.com/developit/mitt", "Spring Boot REST"))
                .thenReturn(ResponseEntity.status(HttpStatus.CREATED).contentType(MediaType.APPLICATION_JSON).body(startUpstreamJson));

        String submitUpstreamJson = objectMapper.writeValueAsString(Map.of(
                "success", true,
                "sessionId", sessionId,
                "status", "PASSED",
                "evaluation", Map.of("passed", true, "score", 85, "feedback", List.of("Good"))
        ));
        when(verificationClient.submitAnswers(eq(sessionId), eq(userId.toString()), anyList()))
                .thenReturn(ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(submitUpstreamJson));

        MockMvc mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GitHubExceptionHandler())
                .build();
        Authentication auth = new UsernamePasswordAuthenticationToken("learner@example.com", null, List.of());

        // 1. Start verification using linked track repo + skillSlug
        mockMvc.perform(post("/api/github/verify/start")
                        .principal(auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                StartGitHubVerificationRequest.builder()
                                        .track("backend-development")
                                        .skillSlug("spring-boot-rest")
                                        .build()
                        )))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sessionId").value(sessionId))
                .andExpect(jsonPath("$.status").value("PENDING_QUIZ"));

        // 2. Submit answers
        mockMvc.perform(post("/api/github/verify/{sessionId}/submit", sessionId)
                        .principal(auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                SubmitGitHubVerificationRequest.builder()
                                        .userAnswers(List.of("A", "B", "C"))
                                        .build()
                        )))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PASSED"));

        // 3. Simulate Node.js github-verification-service publishing Kafka envelope (including a duplicate event)
        rawProducer = new DefaultKafkaProducerFactory<>(
                KafkaTestUtils.producerProps(embeddedKafkaBroker),
                new StringSerializer(),
                new StringSerializer()
        ).createProducer();

        String envelopeJson = objectMapper.writeValueAsString(Map.of(
                "eventId", eventId,
                "eventType", "github.verification.completed",
                "version", 1,
                "occurredAt", "2026-12-17T16:40:00.000Z",
                "correlationId", sessionId,
                "payload", Map.of(
                        "sessionId", sessionId,
                        "userId", userId.toString(),
                        "repositoryFullName", "developit/mitt",
                        "branch", "main",
                        "commitSha", "abc1234",
                        "topicOrMilestone", "Spring Boot REST",
                        "status", "PASSED",
                        "evaluation", Map.of(
                                "passed", true,
                                "score", 85,
                                "feedback", List.of("Great explanation")
                        )
                )
        ));

        rawProducer.send(new ProducerRecord<>(KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_COMPLETED, userId.toString(), envelopeJson)).get();
        rawProducer.send(new ProducerRecord<>(KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_COMPLETED, userId.toString(), envelopeJson)).get();

        // Wait for @KafkaListener to sync the session
        long deadline = System.currentTimeMillis() + 10_000;
        GitHubVerificationStatusResponse current = statusStore.getStatus(sessionId, userId);
        while (!current.kafkaSynced() && System.currentTimeMillis() < deadline) {
            Thread.sleep(100);
            current = statusStore.getStatus(sessionId, userId);
        }
        assertTrue(current.kafkaSynced(), "Expected Kafka event to be consumed and synced");

        // Verify mastery saved exactly once (idempotency on duplicate eventId)
        ArgumentCaptor<UserSkillMastery> masteryCaptor = ArgumentCaptor.forClass(UserSkillMastery.class);
        verify(masteryRepository, times(1)).save(masteryCaptor.capture());
        assertEquals("MASTERED", masteryCaptor.getValue().getStatus());
        assertEquals(85.0, masteryCaptor.getValue().getMasteryScore());
        assertEquals(1, masteryCaptor.getValue().getEvidenceCount());

        // 4. Verify status & list endpoints
        mockMvc.perform(get("/api/github/verify/sessions/{sessionId}/status", sessionId).principal(auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sessionId").value(sessionId))
                .andExpect(jsonPath("$.kafkaSynced").value(true))
                .andExpect(jsonPath("$.status").value("PASSED"))
                .andExpect(jsonPath("$.skillSlug").value("spring-boot-rest"))
                .andExpect(jsonPath("$.skillStatus").value("MASTERED"));

        mockMvc.perform(get("/api/github/verify/sessions").principal(auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].sessionId").value(sessionId));
    }

    @Test
    void flatPublishRawKafkaEvent_UpdatesSkillMasteryAndStatusStore() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID skillId = UUID.randomUUID();
        String sessionId = "67b1b2c3d4e5f67890129999";

        User user = new User();
        user.setId(userId);
        user.setEmail("flat@example.com");

        Skill skill = new Skill();
        skill.setId(skillId);
        skill.setSlug("java-streams");
        skill.setName("Java Streams");
        skill.setActive(true);

        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(skillRepository.findByIdAndActiveTrue(skillId)).thenReturn(Optional.of(skill));
        when(masteryRepository.findByUserIdAndSkillId(userId, skillId)).thenReturn(Optional.empty());
        when(masteryRepository.save(any(UserSkillMastery.class))).thenAnswer(inv -> inv.getArgument(0));

        rawProducer = new DefaultKafkaProducerFactory<>(
                KafkaTestUtils.producerProps(embeddedKafkaBroker),
                new StringSerializer(),
                new StringSerializer()
        ).createProducer();

        String flatJson = objectMapper.writeValueAsString(Map.ofEntries(
                Map.entry("requestId", "req-" + UUID.randomUUID()),
                Map.entry("sessionId", sessionId),
                Map.entry("userId", userId.toString()),
                Map.entry("skillId", skillId.toString()),
                Map.entry("skillSlug", "java-streams"),
                Map.entry("repositoryFullName", "developit/mitt"),
                Map.entry("branch", "main"),
                Map.entry("commitSha", "def5678"),
                Map.entry("topicOrMilestone", "Java Streams"),
                Map.entry("status", "PASSED"),
                Map.entry("evaluation", Map.of("passed", true, "score", 92, "feedback", List.of("Solid")))
        ));

        rawProducer.send(new ProducerRecord<>(KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_COMPLETED, userId.toString(), flatJson)).get();
        rawProducer.send(new ProducerRecord<>(KafkaTopicConfig.TOPIC_GITHUB_VERIFICATION_COMPLETED, userId.toString(), flatJson)).get();

        long deadline = System.currentTimeMillis() + 10_000;
        GitHubVerificationStatusResponse current = null;
        while (System.currentTimeMillis() < deadline) {
            try {
                current = statusStore.getStatus(sessionId, userId);
                if (current.kafkaSynced()) {
                    break;
                }
            } catch (Exception ignored) {
                // Wait until consumer processes record.
            }
            Thread.sleep(100);
        }

        assertNotNull(current);
        assertTrue(current.kafkaSynced());
        assertEquals("PASSED", current.status());
        assertEquals("java-streams", current.skillSlug());
        assertEquals("MASTERED", current.skillStatus());
        verify(masteryRepository, times(1)).save(any(UserSkillMastery.class));
    }
}
