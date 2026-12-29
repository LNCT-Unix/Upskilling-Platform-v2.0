package com.aiupskillingplatform.controllers.roadmap;

import com.aiupskillingplatform.dto.roadmap.TopicQuestionResponseDTO;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.services.roadmap.RoadmapPageService;
import jakarta.persistence.EntityNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.UUID;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class RoadmapPageControllerTest {

    private MockMvc mockMvc;

    @Mock
    private RoadmapPageService roadmapPageService;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private RoadmapPageController roadmapPageController;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(roadmapPageController)
                .setControllerAdvice(new RoadmapExceptionHandler())
                .build();
    }

    @Test
    @DisplayName("GET /api/roadmap/questions - Without track returns 200 and one question per topic")
    void getTopicQuestions_WithoutTrack_ReturnsOk() throws Exception {
        UUID q1Id = UUID.fromString("80000000-0000-0000-0000-000000000001");
        UUID q2Id = UUID.fromString("80000000-0000-0000-0000-000000000002");

        List<TopicQuestionResponseDTO> questions = List.of(
                new TopicQuestionResponseDTO("1-0", "Primitive Data Types", q1Id, 1, "Create a student record."),
                new TopicQuestionResponseDTO("2-0", "Arithmetic Operators", q2Id, 2, "Write a calculator expression.")
        );

        when(roadmapPageService.getTopicQuestions(null, null)).thenReturn(questions);

        mockMvc.perform(get("/api/roadmap/questions")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].topicId").value("1-0"))
                .andExpect(jsonPath("$[0].topicName").value("Primitive Data Types"))
                .andExpect(jsonPath("$[0].questionId").value(q1Id.toString()))
                .andExpect(jsonPath("$[0].questionNumber").value(1))
                .andExpect(jsonPath("$[0].questionText").value("Create a student record."))
                .andExpect(jsonPath("$[1].topicId").value("2-0"))
                .andExpect(jsonPath("$[1].questionNumber").value(2));

        verify(roadmapPageService).getTopicQuestions(null, null);
    }

    @Test
    @DisplayName("GET /api/roadmap/questions?track=backend-development - Passes track parameter")
    void getTopicQuestions_WithTrack_ReturnsOk() throws Exception {
        UUID q1Id = UUID.fromString("80000000-0000-0000-0000-000000000001");
        List<TopicQuestionResponseDTO> questions = List.of(
                new TopicQuestionResponseDTO("1-0", "Primitive Data Types", q1Id, 1, "Create a student record.")
        );

        when(roadmapPageService.getTopicQuestions("backend-development", null)).thenReturn(questions);

        mockMvc.perform(get("/api/roadmap/questions")
                        .param("track", "backend-development")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].topicId").value("1-0"));

        verify(roadmapPageService).getTopicQuestions("backend-development", null);
    }

    @Test
    @DisplayName("GET /api/roadmap/questions?track=unknown - Returns 404 when track does not exist")
    void getTopicQuestions_TrackNotFound_ReturnsNotFound() throws Exception {
        when(roadmapPageService.getTopicQuestions("unknown", null))
                .thenThrow(new EntityNotFoundException("Track not found: unknown"));

        mockMvc.perform(get("/api/roadmap/questions")
                        .param("track", "unknown")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Track not found: unknown"));
    }
}
