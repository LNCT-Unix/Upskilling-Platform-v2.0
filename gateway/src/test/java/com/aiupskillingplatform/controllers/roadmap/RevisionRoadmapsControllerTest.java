package com.aiupskillingplatform.controllers.roadmap;

import com.aiupskillingplatform.dto.revisionroadmaps.GenerateRevisionRoadmapRequest;
import com.aiupskillingplatform.dto.revisionroadmaps.UpdateRevisionChecklistRequest;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.services.roadmap.RevisionRoadmapsService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.security.Principal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class RevisionRoadmapsControllerTest {

    private MockMvc mockMvc;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @Mock
    private RevisionRoadmapsService revisionRoadmapsService;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private RevisionRoadmapsController controller;

    private User testUser;
    private Authentication testAuth;

    @BeforeEach
    void setUp() {
        HandlerMethodArgumentResolver authResolver = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return Authentication.class.isAssignableFrom(parameter.getParameterType());
            }

            @Override
            public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
                                          NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
                Principal principal = webRequest.getUserPrincipal();
                return principal instanceof Authentication ? principal : null;
            }
        };

        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new RoadmapExceptionHandler())
                .setCustomArgumentResolvers(authResolver)
                .build();

        testUser = new User();
        testUser.setId(UUID.randomUUID());
        testUser.setEmail("developer@example.com");
        testUser.setFullName("Test Developer");

        testAuth = new UsernamePasswordAuthenticationToken(
                testUser.getEmail(),
                null,
                List.of(new SimpleGrantedAuthority("ROLE_USER"))
        );
    }

    @Test
    @DisplayName("POST /api/revision-roadmaps/milestone-failed - Unauthenticated returns 401")
    void generateRevisionRoadmap_Unauthenticated_Returns401() throws Exception {
        mockMvc.perform(post("/api/revision-roadmaps/milestone-failed")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("POST /api/revision-roadmaps/milestone-failed - Authenticated returns 201 adaptation")
    void generateRevisionRoadmap_Authenticated_Returns201() throws Exception {
        when(userRepository.findByEmail("developer@example.com")).thenReturn(Optional.of(testUser));

        String mockResponseBody = "{\"success\":true,\"data\":{\"_id\":\"692b1e4c9f8a1234567890ab\",\"status\":\"ACTIVE\"}}";
        when(revisionRoadmapsService.generateForFailedAttempt(eq(testUser), any()))
                .thenReturn(ResponseEntity.status(HttpStatus.CREATED).body(mockResponseBody));

        GenerateRevisionRoadmapRequest req = GenerateRevisionRoadmapRequest.builder()
                .skillSlug("spring-framework-ioc")
                .requestId("req-1")
                .build();

        mockMvc.perform(post("/api/revision-roadmaps/milestone-failed")
                        .principal(testAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isCreated())
                .andExpect(content().json(mockResponseBody));
    }

    @Test
    @DisplayName("GET /api/revision-roadmaps/me - Unauthenticated returns 401")
    void getMyRevisionRoadmaps_Unauthenticated_Returns401() throws Exception {
        mockMvc.perform(get("/api/revision-roadmaps/me"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("GET /api/revision-roadmaps/me - Authenticated forwards filters and returns 200")
    void getMyRevisionRoadmaps_Authenticated_Returns200() throws Exception {
        when(userRepository.findByEmail("developer@example.com")).thenReturn(Optional.of(testUser));

        String mockResponseBody = "{\"success\":true,\"data\":{\"skillSlug\":\"spring-framework-ioc\",\"status\":\"ACTIVE\"}}";
        when(revisionRoadmapsService.getMyRevisionRoadmaps(
                eq(testUser.getId()), eq("spring-framework-ioc"), eq(null), eq(true)))
                .thenReturn(ResponseEntity.ok(mockResponseBody));

        mockMvc.perform(get("/api/revision-roadmaps/me")
                        .principal(testAuth)
                        .param("skillSlug", "spring-framework-ioc")
                        .param("includeArchived", "true"))
                .andExpect(status().isOk())
                .andExpect(content().json(mockResponseBody));
    }

    @Test
    @DisplayName("PATCH /api/revision-roadmaps/{adaptationId}/checklist - Authenticated updates item")
    void updateChecklistItem_Authenticated_Returns200() throws Exception {
        when(userRepository.findByEmail("developer@example.com")).thenReturn(Optional.of(testUser));

        String adaptationId = "692b1e4c9f8a1234567890ab";
        UpdateRevisionChecklistRequest req = UpdateRevisionChecklistRequest.builder()
                .itemId("check-1")
                .completed(true)
                .build();

        String mockResponseBody = "{\"success\":true,\"data\":{\"percentComplete\":25}}";
        when(revisionRoadmapsService.updateChecklistItem(eq(adaptationId), eq(testUser.getId()), eq(req)))
                .thenReturn(ResponseEntity.ok(mockResponseBody));

        mockMvc.perform(patch("/api/revision-roadmaps/" + adaptationId + "/checklist")
                        .principal(testAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(content().json(mockResponseBody));
    }

    @Test
    @DisplayName("PATCH /api/revision-roadmaps/{adaptationId}/checklist - Missing itemId returns 400")
    void updateChecklistItem_InvalidBody_Returns400() throws Exception {
        UpdateRevisionChecklistRequest req = UpdateRevisionChecklistRequest.builder()
                .itemId("")
                .completed(true)
                .build();

        mockMvc.perform(patch("/api/revision-roadmaps/692b1e4c9f8a1234567890ab/checklist")
                        .principal(testAuth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isBadRequest());
    }
}
