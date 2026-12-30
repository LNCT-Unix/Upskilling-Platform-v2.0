package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.*;
import com.aiupskillingplatform.security.CachedUserLookupService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MentorServiceTest {

    @Mock private MentorProfileRepository mentorProfileRepository;
    @Mock private MentorStudentLinkRepository mentorStudentLinkRepository;
    @Mock private UserRepository userRepository;
    @Mock private AssessmentAttemptRepository assessmentAttemptRepository;
    @Mock private AssessmentResponseRepository assessmentResponseRepository;
    @Mock private RoadmapUserProgressRepository roadmapUserProgressRepository;
    @Mock private UserRoadmapProgressRepository userRoadmapProgressRepository;
    @Mock private UserSkillMasteryRepository userSkillMasteryRepository;
    @Mock private CachedUserLookupService cachedUserLookupService;

    @InjectMocks
    private MentorService mentorService;

    @Test
    @DisplayName("createOrGetProfile creates a new mentor profile with MNT-XXXXXXXX key")
    void createOrGetProfile_CreatesNew() {
        User mentorUser = user("mentor@example.com", "Mentor One", Role.MENTOR);
        when(userRepository.findByEmail("mentor@example.com")).thenReturn(Optional.of(mentorUser));
        when(mentorProfileRepository.findByUserId(mentorUser.getId())).thenReturn(Optional.empty());
        when(mentorProfileRepository.existsByMentorKey(anyString())).thenReturn(false);
        when(mentorProfileRepository.saveAndFlush(any(MentorProfile.class))).thenAnswer(inv -> {
            MentorProfile p = inv.getArgument(0);
            p.setId(UUID.randomUUID());
            return p;
        });

        MentorService.ProfileResult result = mentorService.createOrGetProfile(auth("mentor@example.com", "ROLE_MENTOR"));

        assertTrue(result.created());
        assertNotNull(result.profile().id());
        assertEquals(mentorUser.getId(), result.profile().userId());
        assertTrue(result.profile().mentorKey().matches("^MNT-[A-HJ-NP-Z2-9]{8}$"));
        assertTrue(result.profile().active());
    }

    @Test
    @DisplayName("createOrGetProfile returns existing profile without regenerating key")
    void createOrGetProfile_ReturnsExisting() {
        User mentorUser = user("mentor@example.com", "Mentor One", Role.MENTOR);
        MentorProfile existing = profile(mentorUser, "MNT-ABCD2345", true);

        when(userRepository.findByEmail("mentor@example.com")).thenReturn(Optional.of(mentorUser));
        when(mentorProfileRepository.findByUserId(mentorUser.getId())).thenReturn(Optional.of(existing));

        MentorService.ProfileResult result = mentorService.createOrGetProfile(auth("mentor@example.com", "ROLE_MENTOR"));

        assertFalse(result.created());
        assertEquals("MNT-ABCD2345", result.profile().mentorKey());
        verify(mentorProfileRepository, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("joinMentor creates ACTIVE link for valid mentor key")
    void joinMentor_Success() {
        User mentorUser = user("mentor@example.com", "Mentor One", Role.MENTOR);
        User student = user("student@example.com", "Student One", Role.USER);
        MentorProfile mentorProfile = profile(mentorUser, "MNT-ABCD2345", true);

        when(userRepository.findByEmail("student@example.com")).thenReturn(Optional.of(student));
        when(mentorProfileRepository.findByMentorKeyWithUser("MNT-ABCD2345")).thenReturn(Optional.of(mentorProfile));
        when(mentorStudentLinkRepository.findByMentorIdAndStudentId(mentorProfile.getId(), student.getId()))
                .thenReturn(Optional.empty());
        when(mentorStudentLinkRepository.save(any(MentorStudentLink.class))).thenAnswer(inv -> {
            MentorStudentLink l = inv.getArgument(0);
            l.setId(UUID.randomUUID());
            return l;
        });

        JoinMentorResponse response = mentorService.joinMentor(
                new JoinMentorRequest(" mnt-abcd2345 "),
                auth("student@example.com", "ROLE_USER")
        );

        assertEquals(mentorProfile.getId(), response.mentorId());
        assertEquals("Mentor One", response.mentorName());
        assertEquals(student.getId(), response.studentId());
        assertEquals("ACTIVE", response.status());
    }

    @Test
    @DisplayName("joinMentor rejects revoked link with 409 Conflict")
    void joinMentor_RevokedLink_ThrowsConflict() {
        User mentorUser = user("mentor@example.com", "Mentor One", Role.MENTOR);
        User student = user("student@example.com", "Student One", Role.USER);
        MentorProfile mentorProfile = profile(mentorUser, "MNT-ABCD2345", true);
        MentorStudentLink revoked = link(mentorProfile, student, MentorStudentLink.STATUS_REVOKED);

        when(userRepository.findByEmail("student@example.com")).thenReturn(Optional.of(student));
        when(mentorProfileRepository.findByMentorKeyWithUser("MNT-ABCD2345")).thenReturn(Optional.of(mentorProfile));
        when(mentorStudentLinkRepository.findByMentorIdAndStudentId(mentorProfile.getId(), student.getId()))
                .thenReturn(Optional.of(revoked));

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> mentorService.joinMentor(
                        new JoinMentorRequest("MNT-ABCD2345"),
                        auth("student@example.com", "ROLE_USER")
                )
        );
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    @DisplayName("joinMentor rejects duplicate active link with 409 Conflict")
    void joinMentor_DuplicateActiveLink_ThrowsConflict() {
        User mentorUser = user("mentor@example.com", "Mentor One", Role.MENTOR);
        User student = user("student@example.com", "Student One", Role.USER);
        MentorProfile mentorProfile = profile(mentorUser, "MNT-ABCD2345", true);
        MentorStudentLink active = link(mentorProfile, student, MentorStudentLink.STATUS_ACTIVE);

        when(userRepository.findByEmail("student@example.com")).thenReturn(Optional.of(student));
        when(mentorProfileRepository.findByMentorKeyWithUser("MNT-ABCD2345")).thenReturn(Optional.of(mentorProfile));
        when(mentorStudentLinkRepository.findByMentorIdAndStudentId(mentorProfile.getId(), student.getId()))
                .thenReturn(Optional.of(active));

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> mentorService.joinMentor(
                        new JoinMentorRequest("MNT-ABCD2345"),
                        auth("student@example.com", "ROLE_USER")
                )
        );
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    @DisplayName("joinMentor rejects self-join with 400 Bad Request")
    void joinMentor_SelfJoin_ThrowsBadRequest() {
        User mentorUser = user("mentor@example.com", "Mentor One", Role.MENTOR);
        MentorProfile mentorProfile = profile(mentorUser, "MNT-ABCD2345", true);

        when(userRepository.findByEmail("mentor@example.com")).thenReturn(Optional.of(mentorUser));
        when(mentorProfileRepository.findByMentorKeyWithUser("MNT-ABCD2345")).thenReturn(Optional.of(mentorProfile));

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> mentorService.joinMentor(
                        new JoinMentorRequest("MNT-ABCD2345"),
                        auth("mentor@example.com", "ROLE_USER")
                )
        );
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
    }

    @Test
    @DisplayName("getStudents returns both ACTIVE and REVOKED students with latest derived IRT score")
    void getStudents_IncludesAllStatuses() {
        User mentorUser = user("mentor@example.com", "Mentor One", Role.MENTOR);
        MentorProfile mentorProfile = profile(mentorUser, "MNT-ABCD2345", true);
        User s1 = user("s1@example.com", "Student One", Role.USER);
        User s2 = user("s2@example.com", "Student Two", Role.USER);

        MentorStudentLink l1 = link(mentorProfile, s1, MentorStudentLink.STATUS_ACTIVE);
        MentorStudentLink l2 = link(mentorProfile, s2, MentorStudentLink.STATUS_REVOKED);

        AssessmentAttempt latest = attempt(s1, "COMPLETED", 10, Instant.now());
        AssessmentAttempt older = attempt(s1, "COMPLETED", 10, Instant.now().minusSeconds(3600));

        when(userRepository.findByEmail("mentor@example.com")).thenReturn(Optional.of(mentorUser));
        when(mentorProfileRepository.findByUserId(mentorUser.getId())).thenReturn(Optional.of(mentorProfile));
        when(mentorStudentLinkRepository.findByMentorIdWithStudentOrderByLinkedAtDesc(mentorProfile.getId()))
                .thenReturn(List.of(l1, l2));
        when(assessmentAttemptRepository.findByUserIdInAndStatusOrderByCompletedAtDescStartedAtDesc(
                List.of(s1.getId(), s2.getId()), "COMPLETED"))
                .thenReturn(List.of(latest, older));
        when(assessmentResponseRepository.countCorrectByAttemptIds(List.of(latest.getId(), older.getId())))
                .thenReturn(List.of(correctCount(latest.getId(), 8), correctCount(older.getId(), 4)));

        List<MentorStudentSummaryDTO> result = mentorService.getStudents(auth("mentor@example.com", "ROLE_MENTOR"));

        assertEquals(2, result.size());
        assertEquals("ACTIVE", result.get(0).status());
        assertEquals(80.0, result.get(0).latestIrtScore());
        assertEquals(2, result.get(0).completedAssessments());
        assertEquals("REVOKED", result.get(1).status());
        assertNull(result.get(1).latestIrtScore());
        assertEquals(0, result.get(1).completedAssessments());
    }

    @Test
    @DisplayName("getDashboard computes average IRT using latest completed attempt per student and returns null when none")
    void getDashboard_AggregatesLatestAttemptOnly() {
        User mentorUser = user("mentor@example.com", "Mentor One", Role.MENTOR);
        MentorProfile mentorProfile = profile(mentorUser, "MNT-ABCD2345", true);
        User s1 = user("s1@example.com", "Student One", Role.USER);
        User s2 = user("s2@example.com", "Student Two", Role.USER);
        User s3 = user("s3@example.com", "Student Three", Role.USER);

        List<MentorStudentLink> links = List.of(
                link(mentorProfile, s1, MentorStudentLink.STATUS_ACTIVE),
                link(mentorProfile, s2, MentorStudentLink.STATUS_ACTIVE),
                link(mentorProfile, s3, MentorStudentLink.STATUS_REVOKED)
        );

        AssessmentAttempt s1Latest = attempt(s1, "COMPLETED", 10, Instant.now());
        AssessmentAttempt s1Older = attempt(s1, "COMPLETED", 10, Instant.now().minusSeconds(3600));
        AssessmentAttempt s2Latest = attempt(s2, "COMPLETED", 10, Instant.now());

        when(userRepository.findByEmail("mentor@example.com")).thenReturn(Optional.of(mentorUser));
        when(mentorProfileRepository.findByUserId(mentorUser.getId())).thenReturn(Optional.of(mentorProfile));
        when(mentorStudentLinkRepository.findByMentorIdWithStudentOrderByLinkedAtDesc(mentorProfile.getId()))
                .thenReturn(links);
        when(assessmentAttemptRepository.findByUserIdInAndStatusOrderByCompletedAtDescStartedAtDesc(
                anyList(), eq("COMPLETED")))
                .thenReturn(List.of(s1Latest, s1Older, s2Latest));
        when(assessmentResponseRepository.countCorrectByAttemptIds(anyList()))
                .thenReturn(List.of(
                        correctCount(s1Latest.getId(), 9),
                        correctCount(s1Older.getId(), 2),
                        correctCount(s2Latest.getId(), 7)
                ));

        MentorDashboardResponse dashboard = mentorService.getDashboard(auth("mentor@example.com", "ROLE_MENTOR"));

        assertEquals(3, dashboard.totalStudents());
        assertEquals(2, dashboard.activeStudents());
        assertEquals(80.0, dashboard.averageIrtScore()); // (90 + 70) / 2, ignoring s1Older (20)
        assertEquals(2, dashboard.studentsIncludedInAverage());
        assertEquals(2, dashboard.studentsCompletedIrt());
        assertEquals(1, dashboard.studentsNotAttemptedIrt());
    }

    @Test
    @DisplayName("getDashboard returns null average when no valid completed IRT attempts exist")
    void getDashboard_NoCompletedAttempts_ReturnsNullAverage() {
        User mentorUser = user("mentor@example.com", "Mentor One", Role.MENTOR);
        MentorProfile mentorProfile = profile(mentorUser, "MNT-ABCD2345", true);
        User s1 = user("s1@example.com", "Student One", Role.USER);

        when(userRepository.findByEmail("mentor@example.com")).thenReturn(Optional.of(mentorUser));
        when(mentorProfileRepository.findByUserId(mentorUser.getId())).thenReturn(Optional.of(mentorProfile));
        when(mentorStudentLinkRepository.findByMentorIdWithStudentOrderByLinkedAtDesc(mentorProfile.getId()))
                .thenReturn(List.of(link(mentorProfile, s1, MentorStudentLink.STATUS_ACTIVE)));
        when(assessmentAttemptRepository.findByUserIdInAndStatusOrderByCompletedAtDescStartedAtDesc(
                anyList(), eq("COMPLETED")))
                .thenReturn(List.of());

        MentorDashboardResponse dashboard = mentorService.getDashboard(auth("mentor@example.com", "ROLE_MENTOR"));

        assertEquals(1, dashboard.totalStudents());
        assertEquals(1, dashboard.activeStudents());
        assertNull(dashboard.averageIrtScore());
        assertEquals(0, dashboard.studentsIncludedInAverage());
        assertEquals(0, dashboard.studentsCompletedIrt());
        assertEquals(1, dashboard.studentsNotAttemptedIrt());
    }

    private Authentication auth(String email, String role) {
        return new UsernamePasswordAuthenticationToken(email, null, List.of(new SimpleGrantedAuthority(role)));
    }

    private User user(String email, String fullName, Role role) {
        User u = new User();
        u.setId(UUID.randomUUID());
        u.setEmail(email);
        u.setFullName(fullName);
        u.setRole(role);
        u.setStatus(UserStatus.ACTIVE);
        return u;
    }

    private MentorProfile profile(User user, String key, boolean active) {
        MentorProfile p = new MentorProfile();
        p.setId(UUID.randomUUID());
        p.setUser(user);
        p.setMentorKey(key);
        p.setActive(active);
        return p;
    }

    private MentorStudentLink link(MentorProfile mentor, User student, String status) {
        MentorStudentLink l = new MentorStudentLink();
        l.setId(UUID.randomUUID());
        l.setMentor(mentor);
        l.setStudent(student);
        l.setStatus(status);
        l.setLinkedAt(Instant.now());
        return l;
    }

    private AssessmentAttempt attempt(User user, String status, int totalQuestions, Instant completedAt) {
        Track track = new Track();
        track.setId(UUID.randomUUID());
        track.setName("Backend Development");

        AssessmentAttempt a = new AssessmentAttempt();
        a.setId(UUID.randomUUID());
        a.setUser(user);
        a.setTrack(track);
        a.setStatus(status);
        a.setTotalQuestions(totalQuestions);
        a.setAnsweredQuestions(totalQuestions);
        a.setStartedAt(completedAt.minusSeconds(600));
        a.setCompletedAt(completedAt);
        return a;
    }

    @Test
    @DisplayName("onboardMentor adds MENTOR role, preserves USER role, creates profile, and evicts cache")
    void onboardMentor_VerifiedUser_Success() {
        User student = user("student@example.com", "Student One", Role.USER);
        student.setEmailVerified(true);

        when(userRepository.findByEmail("student@example.com")).thenReturn(Optional.of(student));
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(mentorProfileRepository.findByUserId(student.getId())).thenReturn(Optional.empty());
        when(mentorProfileRepository.existsByMentorKey(anyString())).thenReturn(false);
        when(mentorProfileRepository.saveAndFlush(any(MentorProfile.class))).thenAnswer(inv -> {
            MentorProfile p = inv.getArgument(0);
            p.setId(UUID.randomUUID());
            return p;
        });

        MentorOnboardResponse response = mentorService.onboardMentor(auth("student@example.com", "ROLE_USER"));

        assertTrue(response.roleAdded());
        assertTrue(response.profileCreated());
        assertTrue(response.roles().contains(Role.USER));
        assertTrue(response.roles().contains(Role.MENTOR));
        assertNotNull(response.profile());
        assertTrue(response.profile().mentorKey().matches("^MNT-[A-HJ-NP-Z2-9]{8}$"));
        verify(cachedUserLookupService).evictUser("student@example.com");
    }

    @Test
    @DisplayName("onboardMentor supports GitHub OAuth user without password")
    void onboardMentor_GithubUserWithoutPassword_Success() {
        User githubUser = user("gh@example.com", "GH User", Role.USER);
        githubUser.setPasswordHash(null);
        githubUser.setGithubId("12345");
        githubUser.setEmailVerified(true);

        when(userRepository.findByEmail("gh@example.com")).thenReturn(Optional.of(githubUser));
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(mentorProfileRepository.findByUserId(githubUser.getId())).thenReturn(Optional.empty());
        when(mentorProfileRepository.existsByMentorKey(anyString())).thenReturn(false);
        when(mentorProfileRepository.saveAndFlush(any(MentorProfile.class))).thenAnswer(inv -> {
            MentorProfile p = inv.getArgument(0);
            p.setId(UUID.randomUUID());
            return p;
        });

        MentorOnboardResponse response = mentorService.onboardMentor(auth("gh@example.com", "ROLE_USER"));

        assertTrue(response.roleAdded());
        assertTrue(response.profileCreated());
        assertEquals(Set.of(Role.USER, Role.MENTOR), response.roles());
        verify(cachedUserLookupService).evictUser("gh@example.com");
    }

    @Test
    @DisplayName("onboardMentor rejects unverified user with 403")
    void onboardMentor_UnverifiedUser_Rejected() {
        User unverified = user("unverified@example.com", "Unverified", Role.USER);
        unverified.setEmailVerified(false);
        when(userRepository.findByEmail("unverified@example.com")).thenReturn(Optional.of(unverified));

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> mentorService.onboardMentor(auth("unverified@example.com", "ROLE_USER"))
        );

        assertEquals(HttpStatus.FORBIDDEN, ex.getStatusCode());
        verify(userRepository, never()).saveAndFlush(any());
        verifyNoInteractions(mentorProfileRepository, cachedUserLookupService);
    }

    @Test
    @DisplayName("onboardMentor is idempotent for existing mentor with profile")
    void onboardMentor_ExistingMentor_Idempotent() {
        User mentor = user("mentor@example.com", "Mentor One", Role.MENTOR);
        mentor.setEmailVerified(true);
        MentorProfile existing = profile(mentor, "MNT-ABCD2345", true);

        when(userRepository.findByEmail("mentor@example.com")).thenReturn(Optional.of(mentor));
        when(mentorProfileRepository.findByUserId(mentor.getId())).thenReturn(Optional.of(existing));

        MentorOnboardResponse response = mentorService.onboardMentor(auth("mentor@example.com", "ROLE_MENTOR"));

        assertFalse(response.roleAdded());
        assertFalse(response.profileCreated());
        assertEquals("MNT-ABCD2345", response.profile().mentorKey());
        verify(userRepository, never()).saveAndFlush(any());
        verify(mentorProfileRepository, never()).saveAndFlush(any());
        verifyNoInteractions(cachedUserLookupService);
    }

    @Test
    @DisplayName("onboardMentor does not evict cache when profile creation fails")
    void onboardMentor_ProfileFailure_NoCacheEviction() {
        User student = user("fail@example.com", "Fail User", Role.USER);
        student.setEmailVerified(true);
        when(userRepository.findByEmail("fail@example.com")).thenReturn(Optional.of(student));
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(mentorProfileRepository.findByUserId(student.getId())).thenReturn(Optional.empty());
        when(mentorProfileRepository.existsByMentorKey(anyString())).thenReturn(true);

        assertThrows(
                ResponseStatusException.class,
                () -> mentorService.onboardMentor(auth("fail@example.com", "ROLE_USER"))
        );

        verifyNoInteractions(cachedUserLookupService);
    }

    private AssessmentResponseRepository.AttemptCorrectCount correctCount(UUID attemptId, long count) {
        return new AssessmentResponseRepository.AttemptCorrectCount() {
            @Override
            public UUID getAttemptId() {
                return attemptId;
            }

            @Override
            public long getCorrectCount() {
                return count;
            }
        };
    }
}
