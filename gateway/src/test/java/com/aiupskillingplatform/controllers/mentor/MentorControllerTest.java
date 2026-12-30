package com.aiupskillingplatform.controllers.mentor;

import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.services.mentor.MentorService;
import com.aiupskillingplatform.services.mentor.TrackService;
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
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class MentorControllerTest {

    private MockMvc mockMvc;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @Mock
    private MentorService mentorService;

    @Mock
    private TrackService trackService;

    @InjectMocks
    private MentorController controller;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setMessageConverters(new MappingJackson2HttpMessageConverter(objectMapper))
                .setControllerAdvice(new MentorExceptionHandler())
                .build();
    }

    @Test
    @DisplayName("POST /api/mentor/onboard returns 201 when activated and 200 when already active")
    void onboard_StatusCodes() throws Exception {
        UUID profileId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Instant now = Instant.now();
        MentorProfileResponse profile = new MentorProfileResponse(profileId, userId, "MNT-ABCD2345", true, now, now);
        MentorOnboardResponse createdResp = new MentorOnboardResponse(
                userId, "student@example.com", java.util.Set.of(com.aiupskillingplatform.enums.Role.USER, com.aiupskillingplatform.enums.Role.MENTOR),
                true, true, profile, "Mentor capability activated for your account."
        );
        MentorOnboardResponse existingResp = new MentorOnboardResponse(
                userId, "student@example.com", java.util.Set.of(com.aiupskillingplatform.enums.Role.USER, com.aiupskillingplatform.enums.Role.MENTOR),
                false, false, profile, "Mentor capability is already active for your account."
        );
        Authentication auth = auth("student@example.com", "ROLE_USER");

        when(mentorService.onboardMentor(any(Authentication.class)))
                .thenReturn(createdResp)
                .thenReturn(existingResp);

        mockMvc.perform(post("/api/mentor/onboard").principal(auth))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.roleAdded").value(true))
                .andExpect(jsonPath("$.profileCreated").value(true))
                .andExpect(jsonPath("$.profile.mentorKey").value("MNT-ABCD2345"));

        mockMvc.perform(post("/api/mentor/onboard").principal(auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roleAdded").value(false))
                .andExpect(jsonPath("$.profileCreated").value(false));
    }

    @Test
    @DisplayName("POST /api/mentor/profile returns 201 when newly created and 200 when existing")
    void createOrGetProfile_StatusCodes() throws Exception {
        UUID profileId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Instant now = Instant.now();
        MentorProfileResponse response = new MentorProfileResponse(profileId, userId, "MNT-ABCD2345", true, now, now);
        Authentication auth = auth("mentor@example.com", "ROLE_MENTOR");

        when(mentorService.createOrGetProfile(any(Authentication.class)))
                .thenReturn(new MentorService.ProfileResult(response, true))
                .thenReturn(new MentorService.ProfileResult(response, false));

        mockMvc.perform(post("/api/mentor/profile").principal(auth))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.mentorKey").value("MNT-ABCD2345"));

        mockMvc.perform(post("/api/mentor/profile").principal(auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mentorKey").value("MNT-ABCD2345"));
    }

    @Test
    @DisplayName("POST /api/mentor/join validates request body and returns 201")
    void joinMentor_Success() throws Exception {
        UUID linkId = UUID.randomUUID();
        UUID mentorId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        JoinMentorResponse response = new JoinMentorResponse(
                linkId, mentorId, "Mentor One", studentId, "ACTIVE", Instant.now()
        );

        when(mentorService.joinMentor(any(JoinMentorRequest.class), any(Authentication.class)))
                .thenReturn(response);

        mockMvc.perform(post("/api/mentor/join")
                        .principal(auth("student@example.com", "ROLE_USER"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mentorKey\":\"MNT-ABCD2345\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andExpect(jsonPath("$.mentorName").value("Mentor One"));
    }

    @Test
    @DisplayName("POST /api/mentor/join returns 400 when mentorKey is blank")
    void joinMentor_BlankKey_ReturnsBadRequest() throws Exception {
        mockMvc.perform(post("/api/mentor/join")
                        .principal(auth("student@example.com", "ROLE_USER"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mentorKey\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    @DisplayName("GET /api/mentor/students returns all connected students including status")
    void getStudents_ReturnsList() throws Exception {
        UUID studentId = UUID.randomUUID();
        MentorStudentSummaryDTO dto = new MentorStudentSummaryDTO(
                studentId, "Student One", "s1@example.com", "s1",
                "ACTIVE", "REVOKED", Instant.now(), 75.0, 1
        );

        when(mentorService.getStudents(any(Authentication.class))).thenReturn(List.of(dto));

        mockMvc.perform(get("/api/mentor/students")
                        .principal(auth("mentor@example.com", "ROLE_MENTOR")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].studentId").value(studentId.toString()))
                .andExpect(jsonPath("$[0].status").value("REVOKED"))
                .andExpect(jsonPath("$[0].latestIrtScore").value(75.0));
    }

    @Test
    @DisplayName("GET /api/mentor/dashboard returns aggregated dashboard stats")
    void getDashboard_ReturnsStats() throws Exception {
        MentorDashboardResponse response = new MentorDashboardResponse(3, 2, 80.0, 2, 2, 1);
        when(mentorService.getDashboard(any(Authentication.class))).thenReturn(response);

        mockMvc.perform(get("/api/mentor/dashboard")
                        .principal(auth("mentor@example.com", "ROLE_MENTOR")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalStudents").value(3))
                .andExpect(jsonPath("$.activeStudents").value(2))
                .andExpect(jsonPath("$.averageIrtScore").value(80.0))
                .andExpect(jsonPath("$.studentsIncludedInAverage").value(2))
                .andExpect(jsonPath("$.studentsCompletedIrt").value(2))
                .andExpect(jsonPath("$.studentsNotAttemptedIrt").value(1));
    }

    private Authentication auth(String email, String role) {
        return new UsernamePasswordAuthenticationToken(email, null, List.of(new SimpleGrantedAuthority(role)));
    }
}
