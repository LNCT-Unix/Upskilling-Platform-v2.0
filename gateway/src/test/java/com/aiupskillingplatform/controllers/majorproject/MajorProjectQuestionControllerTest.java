package com.aiupskillingplatform.controllers.majorproject;

import com.aiupskillingplatform.dto.majorproject.MajorProjectQuestionResponseDTO;
import com.aiupskillingplatform.services.majorproject.MajorProjectQuestionService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class MajorProjectQuestionControllerTest {

    private MockMvc mockMvc;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @Mock
    private MajorProjectQuestionService majorProjectQuestionService;

    @InjectMocks
    private MajorProjectQuestionController controller;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setMessageConverters(new MappingJackson2HttpMessageConverter(objectMapper))
                .setControllerAdvice(new MajorProjectExceptionHandler())
                .build();
    }

    @Test
    @DisplayName("GET /api/major-projects/random?trackId={uuid} - Returns 200 with wrapped random question")
    void getRandomQuestion_ReturnsOk() throws Exception {
        UUID questionId = UUID.fromString("90000000-0000-0000-0000-000000000002");
        UUID trackId = UUID.randomUUID();
        Authentication auth = new UsernamePasswordAuthenticationToken(
                "learner@example.com",
                null,
                List.of(new SimpleGrantedAuthority("ROLE_USER"))
        );

        MajorProjectQuestionResponseDTO dto = new MajorProjectQuestionResponseDTO(
                questionId,
                trackId,
                2,
                "E-Commerce Order & Inventory Backend",
                "Design and build a Spring Boot and PostgreSQL REST API...",
                List.of("Java OOP & Collections...", "3NF Database & JPA...")
        );

        when(majorProjectQuestionService.getRandomQuestion(eq(trackId), any(Authentication.class)))
                .thenReturn(dto);

        mockMvc.perform(get("/api/major-projects/random")
                        .param("trackId", trackId.toString())
                        .principal(auth)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Random major project question fetched successfully"))
                .andExpect(jsonPath("$.data.id").value(questionId.toString()))
                .andExpect(jsonPath("$.data.trackId").value(trackId.toString()))
                .andExpect(jsonPath("$.data.questionNumber").value(2))
                .andExpect(jsonPath("$.data.title").value("E-Commerce Order & Inventory Backend"))
                .andExpect(jsonPath("$.data.questionText").value("Design and build a Spring Boot and PostgreSQL REST API..."))
                .andExpect(jsonPath("$.data.requirements.length()").value(2))
                .andExpect(jsonPath("$.data.requirements[0]").value("Java OOP & Collections..."))
                .andExpect(jsonPath("$.data.requirements[1]").value("3NF Database & JPA..."));

        verify(majorProjectQuestionService).getRandomQuestion(eq(trackId), eq(auth));
    }

    @Test
    @DisplayName("GET /api/major-projects/random?trackId={uuid} - Returns 404 when no active questions exist")
    void getRandomQuestion_NoActiveQuestions_ReturnsNotFound() throws Exception {
        UUID trackId = UUID.randomUUID();
        when(majorProjectQuestionService.getRandomQuestion(eq(trackId), any()))
                .thenThrow(new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "No active major project questions found for track: " + trackId
                ));

        mockMvc.perform(get("/api/major-projects/random")
                        .param("trackId", trackId.toString())
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.message").value("No active major project questions found for track: " + trackId))
                .andExpect(jsonPath("$.path").value("/api/major-projects/random"));
    }

    @Test
    @DisplayName("GET /api/major-projects/random - Returns 400 when trackId is invalid UUID")
    void getRandomQuestion_InvalidUuid_ReturnsBadRequest() throws Exception {
        mockMvc.perform(get("/api/major-projects/random")
                        .param("trackId", "not-a-uuid")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message").value("Invalid value for parameter 'trackId': expected a valid UUID"));
    }

    @Test
    @DisplayName("GET /api/major-projects/random - Returns 400 when trackId is missing")
    void getRandomQuestion_MissingTrackId_ReturnsBadRequest() throws Exception {
        mockMvc.perform(get("/api/major-projects/random")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"));
    }
}
