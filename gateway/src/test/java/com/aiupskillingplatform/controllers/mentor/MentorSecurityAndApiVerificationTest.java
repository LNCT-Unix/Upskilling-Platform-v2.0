package com.aiupskillingplatform.controllers.mentor;

import com.aiupskillingplatform.controllers.IrtAssessment.AssessmentController;
import com.aiupskillingplatform.controllers.dag.SkillGraphController;
import com.aiupskillingplatform.controllers.roadmap.RoadmapPageController;
import com.aiupskillingplatform.dto.assessment.AnswerResultResponse;
import com.aiupskillingplatform.dto.assessment.AssessmentStepResponse;
import com.aiupskillingplatform.dto.dag.SkillDependencyResponseDTO;
import com.aiupskillingplatform.dto.dag.SkillGraphResponseDTO;
import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.dto.roadmap.*;
import com.aiupskillingplatform.entities.MentorStudentLink;
import com.aiupskillingplatform.entities.Track;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.*;
import com.aiupskillingplatform.security.CachedAuthUser;
import com.aiupskillingplatform.security.CachedUserLookupService;
import com.aiupskillingplatform.security.JwtAuthenticationFilter;
import com.aiupskillingplatform.security.SecurityConfig;
import com.aiupskillingplatform.services.assessment.AssessmentService;
import com.aiupskillingplatform.services.auth.GitHubOAuth2SuccessHandler;
import com.aiupskillingplatform.services.auth.GitHubOAuth2UserService;
import com.aiupskillingplatform.services.auth.JwtService;
import com.aiupskillingplatform.services.auth.UserSessionService;
import com.aiupskillingplatform.services.dag.SkillGraphService;
import com.aiupskillingplatform.services.mentor.*;
import com.aiupskillingplatform.services.roadmap.RoadmapPageService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.cache.CacheManager;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = {
        MentorController.class,
        MentorTrackController.class,
        MentorContentController.class,
        MentorMonitoringController.class,
        RoadmapPageController.class,
        SkillGraphController.class,
        AssessmentController.class
})
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtService.class})
@TestPropertySource(properties = {
        "jwt.secret=58318d0a252b40e367b3dbe80070b8cbcca8c638d188ee45cab3ab1a653483a5",
        "jwt.expiration-ms=900000",
        "jwt.refresh-expiration-ms=2592000000",
        "app.cookie.secure=false",
        "app.rate-limit.enabled=false"
})
class MentorSecurityAndApiVerificationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private JwtService jwtService;

    @MockitoBean private CachedUserLookupService cachedUserLookupService;
    @MockitoBean private UserSessionService userSessionService;
    @MockitoBean private GitHubOAuth2UserService githubOAuth2UserService;
    @MockitoBean private GitHubOAuth2SuccessHandler githubOAuth2SuccessHandler;
    @MockitoBean private ClientRegistrationRepository clientRegistrationRepository;
    @MockitoBean private CacheManager cacheManager;

    @MockitoBean private MentorService mentorService;
    @MockitoBean private TrackService trackService;
    @MockitoBean private MentorContentService mentorContentService;
    @MockitoBean private MentorMonitoringService mentorMonitoringService;
    @MockitoBean private RoadmapPageService roadmapPageService;
    @MockitoBean private SkillGraphService skillGraphService;
    @MockitoBean private AssessmentService assessmentService;

    @MockitoBean private TrackRepository trackRepository;
    @MockitoBean private UserRepository userRepository;
    @MockitoBean private MentorStudentLinkRepository mentorStudentLinkRepository;
    @MockitoBean private StudentTrackEnrollmentRepository enrollmentRepository;
    @MockitoBean private SkillRepository skillRepository;

    private String mentorBearer;
    private String studentBearer;

    @BeforeEach
    void setUp() {
        UUID mentorUserId = UUID.randomUUID();
        UUID mentorSessionId = UUID.randomUUID();
        User mentorEntity = new User();
        mentorEntity.setId(mentorUserId);
        mentorEntity.setEmail("mentor@test.com");
        mentorEntity.setRole(Role.MENTOR);
        mentorEntity.setStatus(UserStatus.ACTIVE);
        CachedAuthUser mentorAuth = new CachedAuthUser(
                mentorUserId, "mentor@test.com", Role.MENTOR, UserStatus.ACTIVE
        );
        when(cachedUserLookupService.findByEmail("mentor@test.com")).thenReturn(mentorAuth);
        when(userSessionService.isSessionActive(mentorSessionId, mentorUserId)).thenReturn(true);
        mentorBearer = "Bearer " + jwtService.generateAccessToken(mentorEntity, mentorSessionId);

        UUID studentUserId = UUID.randomUUID();
        UUID studentSessionId = UUID.randomUUID();
        User studentEntity = new User();
        studentEntity.setId(studentUserId);
        studentEntity.setEmail("student@test.com");
        studentEntity.setRole(Role.USER);
        studentEntity.setStatus(UserStatus.ACTIVE);
        CachedAuthUser studentAuth = new CachedAuthUser(
                studentUserId, "student@test.com", Role.USER, UserStatus.ACTIVE
        );
        when(cachedUserLookupService.findByEmail("student@test.com")).thenReturn(studentAuth);
        when(userSessionService.isSessionActive(studentSessionId, studentUserId)).thenReturn(true);
        studentBearer = "Bearer " + jwtService.generateAccessToken(studentEntity, studentSessionId);
    }

    @Test
    @DisplayName("Unauthenticated requests to protected mentor/enrollment/progress endpoints return 401")
    void unauthenticatedRequests_Return401() throws Exception {
        UUID id = UUID.randomUUID();
        mockMvc.perform(post("/api/mentor/profile")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/mentor/join").contentType(MediaType.APPLICATION_JSON).content("{\"mentorKey\":\"MNT-ABCD2345\"}"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/mentor/tracks/{id}/students", id)).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/roadmap/tracks/{id}", id)).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Cookie-authenticated POST without CSRF token is still rejected with 403")
    void cookiePostWithoutCsrf_Returns403() throws Exception {
        jakarta.servlet.http.Cookie accessCookie = new jakarta.servlet.http.Cookie("access_token", studentBearer.substring(7));
        mockMvc.perform(post("/api/mentor/join")
                        .cookie(accessCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mentorKey\":\"MNT-ABCD2345\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("ROLE_USER cannot access ROLE_MENTOR endpoints (403); ROLE_MENTOR cannot call /api/mentor/join (403)")
    void roleRestrictions_Enforced() throws Exception {
        UUID id = UUID.randomUUID();
        mockMvc.perform(post("/api/mentor/profile").header(HttpHeaders.AUTHORIZATION, studentBearer))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/mentor/students").header(HttpHeaders.AUTHORIZATION, studentBearer))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/mentor/tracks").header(HttpHeaders.AUTHORIZATION, studentBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"T\",\"slug\":\"t\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/mentor/tracks/{id}/students", id).header(HttpHeaders.AUTHORIZATION, studentBearer))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/mentor/join").header(HttpHeaders.AUTHORIZATION, mentorBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mentorKey\":\"MNT-ABCD2345\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Invalid UUID path variables return 400 Bad Request")
    void invalidUuid_Returns400() throws Exception {
        mockMvc.perform(get("/api/mentor/students/not-a-uuid/progress").header(HttpHeaders.AUTHORIZATION, mentorBearer))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/mentor/tracks/not-a-uuid/publish").header(HttpHeaders.AUTHORIZATION, mentorBearer))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/mentor/tracks/not-a-uuid/students").header(HttpHeaders.AUTHORIZATION, mentorBearer))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("Phase 1 & 2 endpoints validate missing/blank request fields (400)")
    void missingFields_Return400() throws Exception {
        mockMvc.perform(post("/api/mentor/join").header(HttpHeaders.AUTHORIZATION, studentBearer)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"mentorKey\":\"\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/mentor/tracks").header(HttpHeaders.AUTHORIZATION, mentorBearer)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"\",\"slug\":\"\"}"))
                .andExpect(status().isBadRequest());
        UUID trackId = UUID.randomUUID();
        UUID skillId = UUID.randomUUID();
        mockMvc.perform(post("/api/mentor/tracks/{id}/skills/{sid}/resources", trackId, skillId)
                        .header(HttpHeaders.AUTHORIZATION, mentorBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"type\":\"\",\"title\":\"\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("Phase 2 & 4 & 5 happy-path HTTP contracts return expected status codes")
    void happyPathContracts() throws Exception {
        UUID trackId = UUID.randomUUID();
        UUID skillId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();

        when(mentorService.getProfile(any())).thenReturn(
                new MentorProfileResponse(UUID.randomUUID(), UUID.randomUUID(), "MNT-ABCD2345", true, Instant.now(), Instant.now())
        );
        mockMvc.perform(get("/api/mentor/profile").header(HttpHeaders.AUTHORIZATION, mentorBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mentorKey").value("MNT-ABCD2345"));

        when(trackService.publishTrack(eq(trackId), any())).thenReturn(
                new TrackPublishResponse(trackId, "cloud-101", "PUBLISHED", true, Instant.now())
        );
        mockMvc.perform(post("/api/mentor/tracks/{id}/publish", trackId).header(HttpHeaders.AUTHORIZATION, mentorBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PUBLISHED"));

        when(mentorContentService.getSkillAssessments(eq(trackId), eq(skillId), any())).thenReturn(List.of());
        mockMvc.perform(get("/api/mentor/tracks/{id}/skills/{sid}/assessments", trackId, skillId)
                        .header(HttpHeaders.AUTHORIZATION, mentorBearer))
                .andExpect(status().isOk());

        when(mentorMonitoringService.getTrackStudents(eq(trackId), any())).thenReturn(List.of());
        mockMvc.perform(get("/api/mentor/tracks/{id}/students", trackId).header(HttpHeaders.AUTHORIZATION, mentorBearer))
                .andExpect(status().isOk());

        when(mentorMonitoringService.getDetailedStudentProgress(eq(studentId), eq(null), any())).thenThrow(
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Student is not connected to this mentor")
        );
        mockMvc.perform(get("/api/mentor/students/{uid}/progress", studentId).header(HttpHeaders.AUTHORIZATION, mentorBearer))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("Student-facing /api/roadmap?track= and /api/tracks/{id}/graph work with authentication")
    void studentRoadmapAndGraphEndpoints() throws Exception {
        UUID trackId = UUID.randomUUID();
        when(roadmapPageService.getRoadmapStructure(eq("backend-development"), any()))
                .thenReturn(new RoadmapStructureResponseDTO(List.of()));
        mockMvc.perform(get("/api/roadmap").param("track", "backend-development")
                        .header(HttpHeaders.AUTHORIZATION, studentBearer))
                .andExpect(status().isOk());

        when(skillGraphService.getSkillGraph(eq(trackId), any()))
                .thenReturn(new SkillGraphResponseDTO(trackId, List.of(), List.of()));
        mockMvc.perform(get("/api/tracks/{id}/graph", trackId)
                        .header(HttpHeaders.AUTHORIZATION, studentBearer))
                .andExpect(status().isOk());

        when(assessmentService.start(eq("backend-development"), eq("BEGINNER"), any()))
                .thenReturn(new AssessmentStepResponse(0, 1, 12, false, null, null));
        mockMvc.perform(get("/api/tracks/backend-development/assessment/start")
                        .header(HttpHeaders.AUTHORIZATION, studentBearer))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("POST /api/mentor/onboard requires authentication and uses authenticated principal")
    void onboardEndpoint_SecurityAndPrincipal() throws Exception {
        mockMvc.perform(post("/api/mentor/onboard"))
                .andExpect(status().isUnauthorized());

        UUID userId = UUID.randomUUID();
        UUID profileId = UUID.randomUUID();
        Instant now = Instant.now();
        MentorProfileResponse profile = new MentorProfileResponse(profileId, userId, "MNT-ONBD1234", true, now, now);
        when(mentorService.onboardMentor(any())).thenReturn(new MentorOnboardResponse(
                userId,
                "student@example.com",
                java.util.Set.of(Role.USER, Role.MENTOR),
                true,
                true,
                profile,
                "Mentor capability activated for your account."
        ));

        mockMvc.perform(post("/api/mentor/onboard")
                        .header(HttpHeaders.AUTHORIZATION, studentBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"attacker@example.com\",\"userId\":\"" + UUID.randomUUID() + "\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.email").value("student@example.com"))
                .andExpect(jsonPath("$.profile.mentorKey").value("MNT-ONBD1234"));
    }
}
