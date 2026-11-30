package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.revisionroadmaps.GenerateRevisionRoadmapRequest;
import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapPayloadDTO;
import com.aiupskillingplatform.dto.revisionroadmaps.UpdateRevisionChecklistRequest;
import com.aiupskillingplatform.entities.MilestoneAttempt;
import com.aiupskillingplatform.entities.MilestoneAttemptQuestion;
import com.aiupskillingplatform.entities.MilestoneQuestion;
import com.aiupskillingplatform.entities.RoadmapResource;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RevisionRoadmapsServiceTest {

    @Mock
    private RevisionRoadmapsClient revisionRoadmapsClient;

    @Mock
    private MilestoneAttemptRepository milestoneAttemptRepository;

    @Mock
    private MilestoneAttemptQuestionRepository milestoneAttemptQuestionRepository;

    @Mock
    private SkillRepository skillRepository;

    @Mock
    private RoadmapStepRepository roadmapStepRepository;

    @Mock
    private RoadmapTopicRepository roadmapTopicRepository;

    @Mock
    private RoadmapResourceRepository roadmapResourceRepository;

    @InjectMocks
    private RevisionRoadmapsService service;

    private User user;
    private Skill skill;
    private MilestoneAttempt failedAttempt;

    @BeforeEach
    void setUp() {
        user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail("dev@example.com");

        skill = new Skill();
        skill.setId(UUID.randomUUID());
        skill.setSlug("spring-framework-ioc");
        skill.setName("Spring Framework and IoC");

        failedAttempt = new MilestoneAttempt();
        failedAttempt.setId(UUID.randomUUID());
        failedAttempt.setUser(user);
        failedAttempt.setSkill(skill);
        failedAttempt.setStatus("COMPLETED");
        failedAttempt.setScore(4);
    }

    @Test
    @DisplayName("generateOnMilestoneFailure sends wrongQuestions, existingTopics, and existingResourceUrls")
    void generateOnMilestoneFailure_BuildsPayloadCorrectly() {
        MilestoneQuestion qWrong = new MilestoneQuestion();
        qWrong.setQuestionText("BeanFactory vs ApplicationContext?");
        qWrong.setExplanation("ApplicationContext eagerly loads singletons.");
        qWrong.setDifficulty("INTERMEDIATE");

        MilestoneQuestion qRight = new MilestoneQuestion();
        qRight.setQuestionText("What is DI?");
        qRight.setDifficulty("BEGINNER");

        MilestoneAttemptQuestion maqWrong = new MilestoneAttemptQuestion();
        maqWrong.setQuestion(qWrong);
        maqWrong.setIsCorrect(false);

        MilestoneAttemptQuestion maqRight = new MilestoneAttemptQuestion();
        maqRight.setQuestion(qRight);
        maqRight.setIsCorrect(true);

        RoadmapStep step = new RoadmapStep();
        step.setId(28);
        step.setTitle("Spring Framework and IoC");

        RoadmapTopic topic = new RoadmapTopic();
        topic.setId("28-0");
        topic.setName("IoC container");
        topic.setPoints(List.of("Inversion of control", "container role"));

        RoadmapResource resource = new RoadmapResource();
        resource.setUrl("https://docs.spring.io/spring-framework/reference/core/beans/introduction.html");

        when(roadmapStepRepository.findFirstByTitleIgnoreCase("Spring Framework and IoC"))
                .thenReturn(Optional.of(step));
        when(roadmapTopicRepository.findByStepIdOrderByOrderAsc(28))
                .thenReturn(List.of(topic));
        when(roadmapResourceRepository.findByTopicId("28-0"))
                .thenReturn(List.of(resource));
        when(revisionRoadmapsClient.generateRevisionRoadmap(any()))
                .thenReturn(ResponseEntity.status(HttpStatus.CREATED).body("{\"success\":true}"));

        service.generateOnMilestoneFailure(user, failedAttempt, List.of(maqWrong, maqRight), 4, 8);

        ArgumentCaptor<RevisionRoadmapPayloadDTO> captor = ArgumentCaptor.forClass(RevisionRoadmapPayloadDTO.class);
        verify(revisionRoadmapsClient).generateRevisionRoadmap(captor.capture());

        RevisionRoadmapPayloadDTO payload = captor.getValue();
        assertThat(payload.getUserId()).isEqualTo(user.getId().toString());
        assertThat(payload.getSkillId()).isEqualTo(skill.getId().toString());
        assertThat(payload.getSkillSlug()).isEqualTo("spring-framework-ioc");
        assertThat(payload.getAttemptId()).isEqualTo(failedAttempt.getId().toString());
        assertThat(payload.getScore()).isEqualTo(4);
        assertThat(payload.getTotalQuestions()).isEqualTo(8);
        assertThat(payload.getWrongQuestions()).hasSize(1);
        assertThat(payload.getWrongQuestions().get(0).getQuestionText()).isEqualTo("BeanFactory vs ApplicationContext?");
        assertThat(payload.getExistingTopics()).hasSize(1);
        assertThat(payload.getExistingTopics().get(0).getName()).isEqualTo("IoC container");
        assertThat(payload.getExistingResourceUrls())
                .containsExactly("https://docs.spring.io/spring-framework/reference/core/beans/introduction.html");
    }

    @Test
    @DisplayName("generateOnMilestoneFailure swallows client exceptions to protect DB transaction")
    void generateOnMilestoneFailure_IsolatesClientErrors() {
        when(roadmapStepRepository.findFirstByTitleIgnoreCase("Spring Framework and IoC"))
                .thenReturn(Optional.empty());
        when(roadmapStepRepository.findAllByOrderByIdAsc()).thenReturn(List.of());
        when(revisionRoadmapsClient.generateRevisionRoadmap(any()))
                .thenThrow(new RuntimeException("Connection refused"));

        assertThatCode(() -> service.generateOnMilestoneFailure(user, failedAttempt, List.of(), 3, 8))
                .doesNotThrowAnyException();
    }

    @Test
    @DisplayName("generateForFailedAttempt rejects attempts owned by another user")
    void generateForFailedAttempt_RejectsOtherOwner() {
        User otherUser = new User();
        otherUser.setId(UUID.randomUUID());

        when(milestoneAttemptRepository.findById(failedAttempt.getId()))
                .thenReturn(Optional.of(failedAttempt));

        GenerateRevisionRoadmapRequest req = GenerateRevisionRoadmapRequest.builder()
                .attemptId(failedAttempt.getId().toString())
                .build();

        assertThatThrownBy(() -> service.generateForFailedAttempt(otherUser, req))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(ex -> ((ResponseStatusException) ex).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    @DisplayName("getMyRevisionRoadmaps and updateChecklistItem delegate to RevisionRoadmapsClient")
    void readAndChecklistUpdate_DelegateToClient() {
        when(revisionRoadmapsClient.getMyRevisionRoadmaps(user.getId().toString(), "spring-framework-ioc", null, false))
                .thenReturn(ResponseEntity.ok("{\"success\":true}"));

        ResponseEntity<String> res = service.getMyRevisionRoadmaps(user.getId(), "spring-framework-ioc", null, false);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);

        UpdateRevisionChecklistRequest req = UpdateRevisionChecklistRequest.builder()
                .itemId("check-1")
                .completed(true)
                .build();
        when(revisionRoadmapsClient.updateChecklistItem("692b1e4c9f8a1234567890ab", user.getId().toString(), req))
                .thenReturn(ResponseEntity.ok("{\"success\":true}"));

        ResponseEntity<String> patchRes = service.updateChecklistItem("692b1e4c9f8a1234567890ab", user.getId(), req);
        assertThat(patchRes.getStatusCode()).isEqualTo(HttpStatus.OK);
    }
}
