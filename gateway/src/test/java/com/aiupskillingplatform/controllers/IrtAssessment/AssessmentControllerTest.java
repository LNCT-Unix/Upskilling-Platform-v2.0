package com.aiupskillingplatform.controllers.IrtAssessment;

import com.aiupskillingplatform.dto.assessment.AnswerResultResponse;
import com.aiupskillingplatform.dto.assessment.AssessmentQuestionDTO;
import com.aiupskillingplatform.dto.assessment.AssessmentSkillDTO;
import com.aiupskillingplatform.dto.assessment.AssessmentStepResponse;
import com.aiupskillingplatform.dto.assessment.SubmitAnswerRequest;
import com.aiupskillingplatform.services.assessment.AssessmentService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class AssessmentControllerTest {

    private MockMvc mockMvc;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @Mock
    private AssessmentService assessmentService;

    @InjectMocks
    private AssessmentController assessmentController;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(assessmentController)
                .setMessageConverters(new MappingJackson2HttpMessageConverter(objectMapper))
                .build();
    }

    @Test
    @DisplayName("GET /api/tracks/{trackSlug}/assessment/start defaults difficulty to BEGINNER when omitted")
    void start_DefaultsDifficultyToBeginner() throws Exception {
        Authentication auth = new UsernamePasswordAuthenticationToken("user@example.com", "N/A", List.of());
        AssessmentStepResponse response = sampleStep("BEGINNER");

        when(assessmentService.start(eq("backend-development"), eq("BEGINNER"), eq(auth)))
                .thenReturn(response);

        mockMvc.perform(get("/api/tracks/{trackSlug}/assessment/start", "backend-development")
                        .principal(auth)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.questionNumber").value(1))
                .andExpect(jsonPath("$.totalQuestions").value(12))
                .andExpect(jsonPath("$.question.difficulty").value("BEGINNER"));

        verify(assessmentService).start("backend-development", "BEGINNER", auth);
    }

    @Test
    @DisplayName("GET /api/tracks/{trackSlug}/assessment/start passes explicit difficulty parameter")
    void start_ExplicitDifficulty() throws Exception {
        Authentication auth = new UsernamePasswordAuthenticationToken("user@example.com", "N/A", List.of());
        AssessmentStepResponse response = sampleStep("MEDIUM");

        when(assessmentService.start(eq("backend-development"), eq("MEDIUM"), eq(auth)))
                .thenReturn(response);

        mockMvc.perform(get("/api/tracks/{trackSlug}/assessment/start", "backend-development")
                        .param("difficulty", "MEDIUM")
                        .principal(auth)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.question.difficulty").value("MEDIUM"));

        verify(assessmentService).start("backend-development", "MEDIUM", auth);
    }

    @Test
    @DisplayName("POST /api/tracks/{trackSlug}/assessment/answers submits answer and returns next step")
    void submitAnswer_Success() throws Exception {
        Authentication auth = new UsernamePasswordAuthenticationToken("user@example.com", "N/A", List.of());
        UUID questionId = UUID.randomUUID();
        SubmitAnswerRequest req = new SubmitAnswerRequest(questionId, "B", "BEGINNER");
        AnswerResultResponse res = new AnswerResultResponse(true, "B", "Correct explanation", sampleStep("BEGINNER"));

        when(assessmentService.submitAnswer(eq("backend-development"), any(SubmitAnswerRequest.class), eq(auth)))
                .thenReturn(res);

        mockMvc.perform(post("/api/tracks/{trackSlug}/assessment/answers", "backend-development")
                        .principal(auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.correct").value(true))
                .andExpect(jsonPath("$.correctAnswer").value("B"))
                .andExpect(jsonPath("$.next.questionNumber").value(1));

        verify(assessmentService).submitAnswer(eq("backend-development"), eq(req), eq(auth));
    }

    @Test
    @DisplayName("POST /api/tracks/{trackSlug}/assessment/answers rejects missing required fields with 400")
    void submitAnswer_ValidationError() throws Exception {
        mockMvc.perform(post("/api/tracks/{trackSlug}/assessment/answers", "backend-development")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());
    }

    private AssessmentStepResponse sampleStep(String difficulty) {
        AssessmentSkillDTO skill = new AssessmentSkillDTO(
                UUID.randomUUID(), "Variables & Data Types", "variables-data-types",
                "Programming Fundamentals", UUID.randomUUID(), "LOCKED"
        );
        AssessmentQuestionDTO question = new AssessmentQuestionDTO(
                UUID.randomUUID(), "Which type holds integers?", "MCQ",
                Map.of("A", "float", "B", "int"), difficulty
        );
        return new AssessmentStepResponse(0, 1, 12, false, skill, question, "Question 1 of 12");
    }
}
