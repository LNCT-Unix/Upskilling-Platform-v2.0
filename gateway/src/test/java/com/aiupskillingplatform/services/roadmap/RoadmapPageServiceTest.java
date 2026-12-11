package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.roadmap.TopicQuestionResponseDTO;
import com.aiupskillingplatform.entities.RoadmapTopic;
import com.aiupskillingplatform.entities.Track;
import com.aiupskillingplatform.repositories.*;
import jakarta.persistence.EntityNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RoadmapPageServiceTest {

    @Mock
    private RoadmapCategoryRepository roadmapCategoryRepository;

    @Mock
    private RoadmapStepRepository stepRepository;

    @Mock
    private RoadmapTopicRepository topicRepository;

    @Mock
    private RoadmapResourceRepository resourceRepository;

    @Mock
    private RoadmapUserProgressRepository userProgressRepository;

    @Mock
    private TrackRepository trackRepository;

    @Mock
    private UserSkillMasteryRepository masteryRepository;

    @Mock
    private CodingQuestionRepository codingQuestionRepository;

    @InjectMocks
    private RoadmapPageService roadmapPageService;

    private UUID trackId;
    private Track track;
    private RoadmapTopic topic1;
    private RoadmapTopic topic2;
    private RoadmapTopic topic3;

    @BeforeEach
    void setUp() {
        trackId = UUID.randomUUID();
        track = new Track();
        track.setId(trackId);
        track.setSlug("backend-development");
        track.setActive(true);

        topic1 = new RoadmapTopic();
        topic1.setId("1-0");
        topic1.setName("Primitive Data Types");
        topic1.setOrder(1);

        topic2 = new RoadmapTopic();
        topic2.setId("22-0");
        topic2.setName("DNS and Domain Names");
        topic2.setOrder(2);

        topic3 = new RoadmapTopic();
        topic3.setId("99-0");
        topic3.setName("Topic Without Questions");
        topic3.setOrder(3);
    }

    @Test
    @DisplayName("getTopicQuestions with track returns first question per topic in topic order")
    void getTopicQuestions_WithTrack_ReturnsOnePerTopic() {
        UUID q1Id = UUID.randomUUID();
        UUID q22Id = UUID.randomUUID();
        UUID q23Id = UUID.randomUUID();

        when(trackRepository.findBySlugAndActiveTrue("backend-development")).thenReturn(Optional.of(track));
        when(topicRepository.findByTrackIdOrderByOrderAsc(trackId)).thenReturn(List.of(topic1, topic2, topic3));
        when(codingQuestionRepository.findTopicQuestionsByTopicIdIn(List.of("1-0", "22-0", "99-0")))
                .thenReturn(List.of(
                        new TopicQuestionResponseDTO("1-0", "Primitive Data Types", q1Id, 1, "Q1 text"),
                        new TopicQuestionResponseDTO("22-0", "DNS and Domain Names", q22Id, 22, "Q22 text"),
                        new TopicQuestionResponseDTO("22-0", "DNS and Domain Names", q23Id, 23, "Q23 text")
                ));

        List<TopicQuestionResponseDTO> result = roadmapPageService.getTopicQuestions("backend-development");

        assertEquals(2, result.size());
        assertEquals("1-0", result.get(0).topicId());
        assertEquals(q1Id, result.get(0).questionId());
        assertEquals(1, result.get(0).questionNumber());
        assertEquals("22-0", result.get(1).topicId());
        assertEquals(q22Id, result.get(1).questionId());
        assertEquals(22, result.get(1).questionNumber());
    }

    @Test
    @DisplayName("getTopicQuestions without track loads all topics across tracks")
    void getTopicQuestions_WithoutTrack_LoadsAllTopics() {
        UUID q1Id = UUID.randomUUID();

        when(topicRepository.findAllByOrderByOrderAsc()).thenReturn(List.of(topic1));
        when(codingQuestionRepository.findTopicQuestionsByTopicIdIn(List.of("1-0")))
                .thenReturn(List.of(
                        new TopicQuestionResponseDTO("1-0", "Primitive Data Types", q1Id, 1, "Q1 text")
                ));

        List<TopicQuestionResponseDTO> result = roadmapPageService.getTopicQuestions(null);

        assertEquals(1, result.size());
        assertEquals("1-0", result.get(0).topicId());
        verifyNoInteractions(trackRepository);
        verify(topicRepository).findAllByOrderByOrderAsc();
    }

    @Test
    @DisplayName("getTopicQuestions returns empty list without querying coding questions when no topics exist")
    void getTopicQuestions_NoTopics_ReturnsEmptyList() {
        when(topicRepository.findAllByOrderByOrderAsc()).thenReturn(List.of());

        List<TopicQuestionResponseDTO> result = roadmapPageService.getTopicQuestions("   ");

        assertTrue(result.isEmpty());
        verifyNoInteractions(codingQuestionRepository);
    }

    @Test
    @DisplayName("getTopicQuestions throws EntityNotFoundException when track does not exist")
    void getTopicQuestions_TrackNotFound_Throws() {
        when(trackRepository.findBySlugAndActiveTrue("missing")).thenReturn(Optional.empty());

        assertThrows(EntityNotFoundException.class, () -> roadmapPageService.getTopicQuestions("missing"));
        verifyNoInteractions(topicRepository, codingQuestionRepository);
    }
}
