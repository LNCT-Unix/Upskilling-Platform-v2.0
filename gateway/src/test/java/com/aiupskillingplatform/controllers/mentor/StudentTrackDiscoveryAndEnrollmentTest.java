package com.aiupskillingplatform.controllers.mentor;

import com.aiupskillingplatform.dto.mentor.StudentTrackDiscoveryDTO;
import com.aiupskillingplatform.dto.mentor.StudentTrackEnrollmentResponse;
import com.aiupskillingplatform.dto.roadmap.MentorRoadmapResponseDTO;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.*;
import com.aiupskillingplatform.services.dag.SkillGraphCacheService;
import com.aiupskillingplatform.services.dag.SkillGraphService;
import com.aiupskillingplatform.services.mentor.StudentTrackService;
import com.aiupskillingplatform.services.roadmap.MentorRoadmapCacheService;
import com.aiupskillingplatform.services.roadmap.MentorRoadmapService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class StudentTrackDiscoveryAndEnrollmentTest {

    @Mock private UserRepository userRepository;
    @Mock private MentorStudentLinkRepository mentorStudentLinkRepository;
    @Mock private TrackRepository trackRepository;
    @Mock private StudentTrackEnrollmentRepository enrollmentRepository;
    @Mock private SkillRepository skillRepository;
    @Mock private SkillDependencyRepository dependencyRepository;
    @Mock private UserSkillMasteryRepository masteryRepository;
    @Mock private SkillGraphCacheService skillGraphCacheService;
    @Mock private MentorRoadmapCacheService mentorRoadmapCacheService;

    private StudentTrackController discoveryController;
    private MentorRoadmapService mentorRoadmapService;
    private SkillGraphService skillGraphService;

    private User mentorUser;
    private MentorProfile mentor;
    private User student;
    private Track publishedTrack;
    private Skill dockerSkill;
    private Authentication studentAuth;
    private Authentication mentorAuth;

    @BeforeEach
    void setUp() {
        StudentTrackService studentTrackService = new StudentTrackService(
                userRepository, mentorStudentLinkRepository, trackRepository, enrollmentRepository, skillRepository
        );
        discoveryController = new StudentTrackController(studentTrackService);
        mentorRoadmapService = new MentorRoadmapService(
                trackRepository, userRepository, mentorStudentLinkRepository, enrollmentRepository, masteryRepository, mentorRoadmapCacheService
        );
        skillGraphService = new SkillGraphService(
                skillRepository, dependencyRepository, trackRepository, userRepository, masteryRepository,
                mentorStudentLinkRepository, enrollmentRepository, skillGraphCacheService
        );

        mentorUser = user("mentor@test.com", "Jane Mentor", Role.MENTOR);
        mentor = new MentorProfile();
        mentor.setId(UUID.randomUUID());
        mentor.setUser(mentorUser);
        mentor.setMentorKey("MNT-TEST1234");
        mentor.setActive(true);

        student = user("student@test.com", "Alex Student", Role.USER);

        publishedTrack = new Track();
        publishedTrack.setId(UUID.randomUUID());
        publishedTrack.setName("Java Backend");
        publishedTrack.setSlug("java-backend");
        publishedTrack.setDescription("Spring Boot path");
        publishedTrack.setMentor(mentor);
        publishedTrack.setStatus(Track.STATUS_PUBLISHED);
        publishedTrack.setActive(true);

        dockerSkill = new Skill();
        dockerSkill.setId(UUID.randomUUID());
        dockerSkill.setTrack(publishedTrack);
        dockerSkill.setName("Docker");
        dockerSkill.setSlug("docker");
        dockerSkill.setDifficultyLevel("BEGINNER");
        dockerSkill.setSortOrder(1);
        dockerSkill.setActive(true);

        studentAuth = auth("student@test.com", "ROLE_USER");
        mentorAuth = auth("mentor@test.com", "ROLE_MENTOR");
    }

    @Test
    @DisplayName("1. Unconnected student cannot discover mentor's tracks")
    void discoverTracks_NotConnected_ReturnsEmpty() {
        when(userRepository.findByEmail("student@test.com")).thenReturn(Optional.of(student));
        when(mentorStudentLinkRepository.findMentorIdsByStudentIdAndStatus(student.getId(), "ACTIVE"))
                .thenReturn(List.of());

        var res = discoveryController.discoverTracks(studentAuth);
        assertEquals(HttpStatus.OK, res.getStatusCode());
        assertTrue(res.getBody().isEmpty());
    }

    @Test
    @DisplayName("2-3. Connected student discovers published tracks as NOT_ENROLLED before enrollment, ENROLLED after")
    void discoverTracks_BeforeAndAfterEnrollment() {
        when(userRepository.findByEmail("student@test.com")).thenReturn(Optional.of(student));
        when(mentorStudentLinkRepository.findMentorIdsByStudentIdAndStatus(student.getId(), "ACTIVE"))
                .thenReturn(List.of(mentor.getId()));
        when(trackRepository.findPublishedByMentorIdsWithMentor(List.of(mentor.getId())))
                .thenReturn(List.of(publishedTrack));
        when(skillRepository.findByTrackIdInAndActiveTrueOrderBySortOrderAsc(List.of(publishedTrack.getId())))
                .thenReturn(List.of(dockerSkill));

        // Before enrollment -> NOT_ENROLLED
        when(enrollmentRepository.findByStudentIdAndTrackIdIn(student.getId(), List.of(publishedTrack.getId())))
                .thenReturn(List.of());

        List<StudentTrackDiscoveryDTO> before = discoveryController.discoverTracks(studentAuth).getBody();
        assertEquals(1, before.size());
        assertEquals("NOT_ENROLLED", before.get(0).enrollmentStatus());
        assertEquals("Jane Mentor", before.get(0).mentorName());
        assertEquals(1, before.get(0).skills().size());

        // After enrollment -> ENROLLED
        StudentTrackEnrollment activeEnroll = enrollment(student, publishedTrack, "ACTIVE");
        when(enrollmentRepository.findByStudentIdAndTrackIdIn(student.getId(), List.of(publishedTrack.getId())))
                .thenReturn(List.of(activeEnroll));

        List<StudentTrackDiscoveryDTO> after = discoveryController.discoverTracks(studentAuth).getBody();
        assertEquals(1, after.size());
        assertEquals("ENROLLED", after.get(0).enrollmentStatus());
    }

    @Test
    @DisplayName("4-6. Enroll creates ACTIVE (201), duplicate returns 409, DROPPED reactivates (200)")
    void enroll_CreateDuplicateReactivate() {
        when(userRepository.findByEmail("student@test.com")).thenReturn(Optional.of(student));
        when(trackRepository.findById(publishedTrack.getId())).thenReturn(Optional.of(publishedTrack));
        when(mentorStudentLinkRepository.findByMentorIdAndStudentId(mentor.getId(), student.getId()))
                .thenReturn(Optional.of(link(mentor, student, "ACTIVE")));
        when(enrollmentRepository.save(any(StudentTrackEnrollment.class))).thenAnswer(inv -> {
            StudentTrackEnrollment e = inv.getArgument(0);
            if (e.getId() == null) e.setId(UUID.randomUUID());
            return e;
        });

        // First enroll -> 201 Created
        when(enrollmentRepository.findByStudentIdAndTrackId(student.getId(), publishedTrack.getId()))
                .thenReturn(Optional.empty());
        var created = discoveryController.enrollInTrack(publishedTrack.getId(), studentAuth);
        assertEquals(HttpStatus.CREATED, created.getStatusCode());
        assertEquals("ACTIVE", created.getBody().status());

        // Duplicate ACTIVE -> 409 Conflict
        StudentTrackEnrollment existingActive = enrollment(student, publishedTrack, "ACTIVE");
        when(enrollmentRepository.findByStudentIdAndTrackId(student.getId(), publishedTrack.getId()))
                .thenReturn(Optional.of(existingActive));
        ResponseStatusException dupEx = assertThrows(
                ResponseStatusException.class,
                () -> discoveryController.enrollInTrack(publishedTrack.getId(), studentAuth)
        );
        assertEquals(HttpStatus.CONFLICT, dupEx.getStatusCode());

        // DROPPED -> reactivated 200 OK
        StudentTrackEnrollment dropped = enrollment(student, publishedTrack, "DROPPED");
        when(enrollmentRepository.findByStudentIdAndTrackId(student.getId(), publishedTrack.getId()))
                .thenReturn(Optional.of(dropped));
        var reactivated = discoveryController.enrollInTrack(publishedTrack.getId(), studentAuth);
        assertEquals(HttpStatus.OK, reactivated.getStatusCode());
        assertEquals("ACTIVE", reactivated.getBody().status());
    }

    @Test
    @DisplayName("7-9. Roadmap & SkillGraph require BOTH ACTIVE link and ACTIVE enrollment; owner mentor retains access")
    void roadmapAndGraph_AccessControl() {
        when(trackRepository.findById(publishedTrack.getId())).thenReturn(Optional.of(publishedTrack));
        when(userRepository.findByEmail("student@test.com")).thenReturn(Optional.of(student));
        when(userRepository.findByEmail("mentor@test.com")).thenReturn(Optional.of(mentorUser));

        MentorRoadmapResponseDTO cached = new MentorRoadmapResponseDTO(
                publishedTrack.getId(), "Java Backend", "java-backend", "Desc",
                mentor.getId(), "PUBLISHED", List.of()
        );
        when(mentorRoadmapCacheService.getStaticMentorRoadmap(publishedTrack.getId())).thenReturn(cached);
        when(skillGraphCacheService.getTopologicalNodes(publishedTrack.getId())).thenReturn(List.of());
        when(skillGraphCacheService.getEdges(publishedTrack.getId())).thenReturn(List.of());

        // Connected but NOT enrolled -> 403 on BOTH roadmap & graph
        when(mentorStudentLinkRepository.findByMentorIdAndStudentId(mentor.getId(), student.getId()))
                .thenReturn(Optional.of(link(mentor, student, "ACTIVE")));
        when(enrollmentRepository.findByStudentIdAndTrackId(student.getId(), publishedTrack.getId()))
                .thenReturn(Optional.empty());

        assertEquals(HttpStatus.FORBIDDEN, assertThrows(ResponseStatusException.class,
                () -> mentorRoadmapService.getMentorRoadmap(publishedTrack.getId(), studentAuth)).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN, assertThrows(ResponseStatusException.class,
                () -> skillGraphService.getSkillGraph(publishedTrack.getId(), studentAuth)).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN, assertThrows(ResponseStatusException.class,
                () -> skillGraphService.getPersonalizedSkillGraph(publishedTrack.getId(), studentAuth)).getStatusCode());

        // DROPPED enrollment -> 403
        when(enrollmentRepository.findByStudentIdAndTrackId(student.getId(), publishedTrack.getId()))
                .thenReturn(Optional.of(enrollment(student, publishedTrack, "DROPPED")));
        assertEquals(HttpStatus.FORBIDDEN, assertThrows(ResponseStatusException.class,
                () -> mentorRoadmapService.getMentorRoadmap(publishedTrack.getId(), studentAuth)).getStatusCode());

        // REVOKED mentor link even with ACTIVE enrollment -> 403
        when(mentorStudentLinkRepository.findByMentorIdAndStudentId(mentor.getId(), student.getId()))
                .thenReturn(Optional.of(link(mentor, student, "REVOKED")));
        when(enrollmentRepository.findByStudentIdAndTrackId(student.getId(), publishedTrack.getId()))
                .thenReturn(Optional.of(enrollment(student, publishedTrack, "ACTIVE")));
        assertEquals(HttpStatus.FORBIDDEN, assertThrows(ResponseStatusException.class,
                () -> skillGraphService.getSkillGraph(publishedTrack.getId(), studentAuth)).getStatusCode());

        // ACTIVE link + ACTIVE enrollment -> 200
        when(mentorStudentLinkRepository.findByMentorIdAndStudentId(mentor.getId(), student.getId()))
                .thenReturn(Optional.of(link(mentor, student, "ACTIVE")));
        assertNotNull(mentorRoadmapService.getMentorRoadmap(publishedTrack.getId(), studentAuth));
        assertNotNull(skillGraphService.getSkillGraph(publishedTrack.getId(), studentAuth));
        assertNotNull(skillGraphService.getPersonalizedSkillGraph(publishedTrack.getId(), studentAuth));

        // Mentor owner retains access without link/enrollment
        assertNotNull(mentorRoadmapService.getMentorRoadmap(publishedTrack.getId(), mentorAuth));
        assertNotNull(skillGraphService.getSkillGraph(publishedTrack.getId(), mentorAuth));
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

    private MentorStudentLink link(MentorProfile m, User s, String status) {
        MentorStudentLink l = new MentorStudentLink();
        l.setId(UUID.randomUUID());
        l.setMentor(m);
        l.setStudent(s);
        l.setStatus(status);
        return l;
    }

    private StudentTrackEnrollment enrollment(User s, Track t, String status) {
        StudentTrackEnrollment e = new StudentTrackEnrollment();
        e.setId(UUID.randomUUID());
        e.setStudent(s);
        e.setTrack(t);
        e.setStatus(status);
        return e;
    }
}
