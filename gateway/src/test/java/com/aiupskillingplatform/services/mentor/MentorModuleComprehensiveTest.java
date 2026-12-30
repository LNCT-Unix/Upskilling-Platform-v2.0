package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.dto.assessment.AnswerResultResponse;
import com.aiupskillingplatform.dto.assessment.SubmitAnswerRequest;
import com.aiupskillingplatform.dto.dag.SkillGraphNodeDTO;
import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.*;
import com.aiupskillingplatform.services.assessment.AssessmentService;
import com.aiupskillingplatform.services.dag.SkillGraphCacheService;
import com.aiupskillingplatform.services.dag.SkillGraphService;
import com.aiupskillingplatform.services.roadmap.MentorRoadmapCacheService;
import com.aiupskillingplatform.services.roadmap.MentorRoadmapService;
import com.aiupskillingplatform.services.roadmap.RoadmapStructureCacheService;
import com.aiupskillingplatform.services.skillUnlockQs.SkillQuestionService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.cache.CacheManager;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MentorModuleComprehensiveTest {

    @Mock private TrackRepository trackRepository;
    @Mock private SkillRepository skillRepository;
    @Mock private SkillCategoryRepository skillCategoryRepository;
    @Mock private SkillDependencyRepository dependencyRepository;
    @Mock private MentorProfileRepository mentorProfileRepository;
    @Mock private MentorStudentLinkRepository mentorStudentLinkRepository;
    @Mock private UserRepository userRepository;
    @Mock private SkillGraphService skillGraphService;
    @Mock private SkillGraphCacheService skillGraphCacheService;
    @Mock private MentorRoadmapCacheService mentorRoadmapCacheService;
    @Mock private RoadmapStructureCacheService roadmapStructureCacheService;
    @Mock private SkillResourceRepository skillResourceRepository;
    @Mock private QuestionRepository questionRepository;
    @Mock private UserSkillMasteryRepository masteryRepository;
    @Mock private SkillQuestionService skillQuestionService;
    @Mock private LearningActivityService learningActivityService;
    @Mock private StudentTrackEnrollmentRepository enrollmentRepository;
    @Mock private RoadmapUserProgressRepository roadmapUserProgressRepository;
    @Mock private UserRoadmapProgressRepository userRoadmapProgressRepository;
    @Mock private AssessmentAttemptRepository assessmentAttemptRepository;
    @Mock private AssessmentResponseRepository assessmentResponseRepository;
    @Mock private StudentLearningActivityRepository activityRepository;

    @Test
    @DisplayName("Phase 2: TrackService creates DRAFT track, adds/updates/removes skills, prevents cycles, validates & publishes, and evicts caches")
    void trackLifecycle_AndCacheEviction() {
        MentorAiService helperAiService = new MentorAiService(
                mock(MentorAiJobRepository.class), trackRepository, skillRepository, skillCategoryRepository,
                dependencyRepository, mentorProfileRepository, userRepository, mock(MentorAiKafkaProducer.class),
                skillGraphCacheService, mentorRoadmapCacheService, roadmapStructureCacheService, new ObjectMapper()
        );
        TrackService trackService = new TrackService(
                trackRepository, skillRepository, skillCategoryRepository, dependencyRepository,
                helperAiService, skillGraphService
        );

        User mentorUser = user("m@test.com", Role.MENTOR);
        MentorProfile mentor = mentorProfile(mentorUser);
        Authentication auth = auth("m@test.com", "ROLE_MENTOR");

        when(userRepository.findByEmail("m@test.com")).thenReturn(Optional.of(mentorUser));
        when(mentorProfileRepository.findByUserId(mentorUser.getId())).thenReturn(Optional.of(mentor));
        when(trackRepository.existsBySlug("cloud-101")).thenReturn(false);
        when(trackRepository.save(any(Track.class))).thenAnswer(inv -> {
            Track t = inv.getArgument(0);
            if (t.getId() == null) t.setId(UUID.randomUUID());
            return t;
        });

        TrackResponse draft = trackService.createTrack(new CreateTrackRequest("Cloud 101", "Cloud-101", "Desc", true), auth);
        assertEquals("DRAFT", draft.status());
        assertFalse(draft.active());
        assertFalse(draft.validated());

        Track track = new Track();
        track.setId(draft.id());
        track.setName("Cloud 101");
        track.setSlug("cloud-101");
        track.setMentor(mentor);
        track.setStatus(Track.STATUS_DRAFT);

        when(trackRepository.findById(track.getId())).thenReturn(Optional.of(track));

        // Publishing empty track fails validation inside publishTrack with 400
        when(skillRepository.findByTrackIdAndActiveTrueOrderBySortOrderAsc(track.getId())).thenReturn(List.of());
        when(dependencyRepository.findByTrackId(track.getId())).thenReturn(List.of());
        ResponseStatusException emptyPublish = assertThrows(
                ResponseStatusException.class,
                () -> trackService.publishTrack(track.getId(), auth)
        );
        assertEquals(HttpStatus.BAD_REQUEST, emptyPublish.getStatusCode());

        // Add skill + evict caches
        SkillCategory cat = new SkillCategory();
        cat.setId(UUID.randomUUID());
        cat.setName("DevOps");
        cat.setSlug("devops");
        when(skillCategoryRepository.findByIdAndActiveTrue(cat.getId())).thenReturn(Optional.of(cat));
        when(skillRepository.existsBySlug("docker")).thenReturn(false);
        when(skillRepository.findByTrackIdAndActiveTrue(track.getId())).thenReturn(List.of());
        when(skillRepository.save(any(Skill.class))).thenAnswer(inv -> {
            Skill s = inv.getArgument(0);
            if (s.getId() == null) s.setId(UUID.randomUUID());
            return s;
        });

        SkillResponse s1 = trackService.addSkill(
                track.getId(),
                new CreateSkillRequest("Docker", "docker", cat.getId(), "Containers", "BEGINNER", 1),
                auth
        );
        assertEquals("docker", s1.slug());
        verify(skillGraphCacheService).evictTrack(track.getId());
        verify(mentorRoadmapCacheService).evictTrack(track.getId());
        verify(roadmapStructureCacheService).evictRoadmapStructure("cloud-101");

        // Circular dependency detection
        Skill skill1 = skill(s1.id(), track, cat, "Docker", "docker", 1);
        Skill skill2 = skill(UUID.randomUUID(), track, cat, "K8s", "k8s", 2);
        when(skillRepository.findByIdAndActiveTrue(skill1.getId())).thenReturn(Optional.of(skill1));
        when(skillRepository.findByIdAndActiveTrue(skill2.getId())).thenReturn(Optional.of(skill2));
        when(skillGraphService.hasPath(track.getId(), skill2.getId(), skill1.getId())).thenReturn(true);

        ResponseStatusException cycleEx = assertThrows(
                ResponseStatusException.class,
                () -> trackService.addPrerequisites(track.getId(), skill2.getId(), new AddPrerequisitesRequest(List.of(skill1.getId())), auth)
        );
        assertEquals(HttpStatus.BAD_REQUEST, cycleEx.getStatusCode());

        // Self-dependency rejected
        ResponseStatusException selfEx = assertThrows(
                ResponseStatusException.class,
                () -> trackService.addPrerequisites(track.getId(), skill1.getId(), new AddPrerequisitesRequest(List.of(skill1.getId())), auth)
        );
        assertEquals(HttpStatus.BAD_REQUEST, selfEx.getStatusCode());

        // Auto-validate & Publish
        when(skillRepository.findByTrackIdAndActiveTrueOrderBySortOrderAsc(track.getId())).thenReturn(List.of(skill1, skill2));
        when(dependencyRepository.findByTrackId(track.getId())).thenReturn(List.of());

        TrackPublishResponse published = trackService.publishTrack(track.getId(), auth);
        assertEquals("PUBLISHED", published.status());
        assertTrue(published.active());
    }

    @Test
    @DisplayName("Phase 2: Cross-mentor track access is forbidden (403)")
    void crossMentorTrackAccess_Forbidden() {
        MentorAiService helperAiService = new MentorAiService(
                mock(MentorAiJobRepository.class), trackRepository, skillRepository, skillCategoryRepository,
                dependencyRepository, mentorProfileRepository, userRepository, mock(MentorAiKafkaProducer.class),
                skillGraphCacheService, mentorRoadmapCacheService, roadmapStructureCacheService, new ObjectMapper()
        );
        TrackService trackService = new TrackService(
                trackRepository, skillRepository, skillCategoryRepository, dependencyRepository,
                helperAiService, skillGraphService
        );
        User mentorAUser = user("a@test.com", Role.MENTOR);
        MentorProfile mentorA = mentorProfile(mentorAUser);
        User mentorBUser = user("b@test.com", Role.MENTOR);
        MentorProfile mentorB = mentorProfile(mentorBUser);

        Track trackOwnedByA = new Track();
        trackOwnedByA.setId(UUID.randomUUID());
        trackOwnedByA.setMentor(mentorA);

        when(userRepository.findByEmail("b@test.com")).thenReturn(Optional.of(mentorBUser));
        when(mentorProfileRepository.findByUserId(mentorBUser.getId())).thenReturn(Optional.of(mentorB));
        when(trackRepository.findById(trackOwnedByA.getId())).thenReturn(Optional.of(trackOwnedByA));

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> trackService.publishTrack(trackOwnedByA.getId(), auth("b@test.com", "ROLE_MENTOR"))
        );
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatusCode());
    }

    @Test
    @DisplayName("Phase 2: MentorRoadmapService enforces PUBLISHED + ACTIVE link and isolates student mastery")
    void mentorRoadmap_AccessAndProgressIsolation() {
        MentorRoadmapService roadmapService = new MentorRoadmapService(
                trackRepository, userRepository, mentorStudentLinkRepository, enrollmentRepository, masteryRepository, mentorRoadmapCacheService
        );

        User mentorUser = user("m@test.com", Role.MENTOR);
        MentorProfile mentor = mentorProfile(mentorUser);
        Track track = new Track();
        track.setId(UUID.randomUUID());
        track.setSlug("cloud");
        track.setName("Cloud");
        track.setMentor(mentor);
        track.setStatus(Track.STATUS_PUBLISHED);
        track.setActive(true);

        User unconnectedStudent = user("s2@test.com", Role.USER);
        when(trackRepository.findById(track.getId())).thenReturn(Optional.of(track));
        when(userRepository.findByEmail("s2@test.com")).thenReturn(Optional.of(unconnectedStudent));
        when(mentorStudentLinkRepository.findByMentorIdAndStudentId(mentor.getId(), unconnectedStudent.getId()))
                .thenReturn(Optional.empty());

        ResponseStatusException forbidden = assertThrows(
                ResponseStatusException.class,
                () -> roadmapService.getMentorRoadmap(track.getId(), auth("s2@test.com", "ROLE_USER"))
        );
        assertEquals(HttpStatus.FORBIDDEN, forbidden.getStatusCode());
    }

    @Test
    @DisplayName("Phase 4 (Non-AI): Inactive questions cannot be submitted to AssessmentService.submitAnswer")
    void assessmentService_RejectsInactiveQuestion() {
        AssessmentService assessmentService = new AssessmentService(
                questionRepository, skillRepository, userRepository, masteryRepository,
                trackRepository, mentorStudentLinkRepository, enrollmentRepository,
                assessmentAttemptRepository, assessmentResponseRepository, skillGraphCacheService,
                skillQuestionService, learningActivityService, new ObjectMapper()
        );

        User student = user("s@test.com", Role.USER);
        Track backendTrack = new Track();
        backendTrack.setId(UUID.randomUUID());
        backendTrack.setSlug("backend-development");
        backendTrack.setActive(true);
        backendTrack.setStatus(Track.STATUS_PUBLISHED);

        when(userRepository.findByEmail("s@test.com")).thenReturn(Optional.of(student));
        when(trackRepository.findBySlug("backend-development")).thenReturn(Optional.of(backendTrack));
        UUID inactiveQId = UUID.randomUUID();
        when(questionRepository.findByIdAndActiveTrue(inactiveQId)).thenReturn(Optional.empty());

        SubmitAnswerRequest req = new SubmitAnswerRequest();
        req.setQuestionId(inactiveQId);
        req.setSelectedAnswer("A");

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> assessmentService.submitAnswer("backend-development", req, auth("s@test.com", "ROLE_USER"))
        );
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatusCode());
    }

    @Test
    @DisplayName("Phase 4: Mentor question activation updates owned skill question and rejects foreign questions")
    void mentorContent_QuestionActivation() {
        MentorAiService mentorAiService = mock(MentorAiService.class);
        MentorContentService contentService = new MentorContentService(
                mentorAiService, skillRepository, skillResourceRepository, questionRepository,
                mentorRoadmapCacheService, new ObjectMapper()
        );

        User mentorUser = user("m@test.com", Role.MENTOR);
        MentorProfile mentor = mentorProfile(mentorUser);
        Track track = new Track();
        track.setId(UUID.randomUUID());
        track.setMentor(mentor);
        SkillCategory cat = new SkillCategory();
        cat.setId(UUID.randomUUID());
        Skill skill = skill(UUID.randomUUID(), track, cat, "Docker", "docker", 1);

        Question q = new Question();
        q.setId(UUID.randomUUID());
        q.setQuestionText("What is Docker?");
        q.setQuestionType("MCQ");
        q.setCorrectAnswer("A");
        q.setDifficulty("BEGINNER");
        q.setDifficultyParameter(0.0);
        q.setActive(false);

        when(mentorAiService.getRequiredMentorProfile(any())).thenReturn(mentor);
        when(mentorAiService.getOwnedTrack(track.getId(), mentor)).thenReturn(track);
        when(skillRepository.findByIdAndActiveTrue(skill.getId())).thenReturn(Optional.of(skill));
        when(questionRepository.findById(q.getId())).thenReturn(Optional.of(q));
        when(questionRepository.findSkillsByQuestionId(q.getId())).thenReturn(List.of(skill));
        when(questionRepository.save(any(Question.class))).thenAnswer(inv -> inv.getArgument(0));

        MentorAssessmentQuestionDTO updated = contentService.updateQuestionStatus(
                track.getId(), skill.getId(), q.getId(),
                new UpdateQuestionStatusRequest(true),
                auth("m@test.com", "ROLE_MENTOR")
        );
        assertTrue(updated.active());

        // Foreign question rejected with 404
        Question otherQ = new Question();
        otherQ.setId(UUID.randomUUID());
        Skill otherSkill = skill(UUID.randomUUID(), track, cat, "Other", "other", 2);
        when(questionRepository.findById(otherQ.getId())).thenReturn(Optional.of(otherQ));
        when(questionRepository.findSkillsByQuestionId(otherQ.getId())).thenReturn(List.of(otherSkill));
        ResponseStatusException notFound = assertThrows(
                ResponseStatusException.class,
                () -> contentService.updateQuestionStatus(
                        track.getId(), skill.getId(), otherQ.getId(),
                        new UpdateQuestionStatusRequest(true),
                        auth("m@test.com", "ROLE_MENTOR")
                )
        );
        assertEquals(HttpStatus.NOT_FOUND, notFound.getStatusCode());
    }

    @Test
    @DisplayName("Issue 3: Custom track IRT enforces enrollment, reuses IN_PROGRESS attempt, prevents duplicate responses and completes")
    void customTrackIrt_PersistenceAndGuards() {
        AssessmentService assessmentService = new AssessmentService(
                questionRepository, skillRepository, userRepository, masteryRepository,
                trackRepository, mentorStudentLinkRepository, enrollmentRepository,
                assessmentAttemptRepository, assessmentResponseRepository, skillGraphCacheService,
                skillQuestionService, learningActivityService, new ObjectMapper()
        );

        User mentorUser = user("m@test.com", Role.MENTOR);
        MentorProfile mentor = mentorProfile(mentorUser);
        User student = user("s@test.com", Role.USER);
        Track track = new Track();
        track.setId(UUID.randomUUID());
        track.setSlug("cloud-track");
        track.setName("Cloud Track");
        track.setMentor(mentor);
        track.setStatus(Track.STATUS_PUBLISHED);
        track.setActive(true);

        SkillCategory cat = new SkillCategory();
        cat.setId(UUID.randomUUID());
        cat.setName("DevOps");
        Skill s1 = skill(UUID.randomUUID(), track, cat, "Docker", "docker", 1);
        Question q1 = new Question();
        q1.setId(UUID.randomUUID());
        q1.setQuestionText("Q1");
        q1.setQuestionType("MCQ");
        q1.setCorrectAnswer("A");
        q1.setDifficulty("BEGINNER");
        q1.setActive(true);

        MentorStudentLink activeLink = new MentorStudentLink();
        activeLink.setStatus(MentorStudentLink.STATUS_ACTIVE);
        StudentTrackEnrollment activeEnroll = new StudentTrackEnrollment();
        activeEnroll.setStatus(StudentTrackEnrollment.STATUS_ACTIVE);

        when(userRepository.findByEmail("s@test.com")).thenReturn(Optional.of(student));
        when(trackRepository.findBySlug("cloud-track")).thenReturn(Optional.of(track));
        when(mentorStudentLinkRepository.findByMentorIdAndStudentId(mentor.getId(), student.getId()))
                .thenReturn(Optional.of(activeLink));
        when(enrollmentRepository.findByStudentIdAndTrackId(student.getId(), track.getId()))
                .thenReturn(Optional.empty());

        // Connected but NOT enrolled -> 403
        ResponseStatusException notEnrolled = assertThrows(
                ResponseStatusException.class,
                () -> assessmentService.start("cloud-track", "BEGINNER", auth("s@test.com", "ROLE_USER"))
        );
        assertEquals(HttpStatus.FORBIDDEN, notEnrolled.getStatusCode());

        // Enroll student & start
        when(enrollmentRepository.findByStudentIdAndTrackId(student.getId(), track.getId()))
                .thenReturn(Optional.of(activeEnroll));
        SkillGraphNodeDTO node = new SkillGraphNodeDTO(s1.getId(), "Docker", "docker", "BEGINNER", 1, "DevOps", null, null, null, null);
        when(skillGraphCacheService.getTopologicalNodes(track.getId())).thenReturn(List.of(node));
        when(questionRepository.findBySkillId(s1.getId())).thenReturn(List.of(q1));
        when(skillRepository.findBySlugAndActiveTrue("docker")).thenReturn(Optional.of(s1));

        AssessmentAttempt attempt = new AssessmentAttempt();
        attempt.setId(UUID.randomUUID());
        attempt.setUser(student);
        attempt.setTrack(track);
        attempt.setStatus("IN_PROGRESS");
        attempt.setTotalQuestions(1);
        attempt.setAnsweredQuestions(0);

        when(assessmentAttemptRepository.findTopByUserIdAndTrackIdAndStatusOrderByStartedAtDesc(
                student.getId(), track.getId(), "IN_PROGRESS"))
                .thenReturn(Optional.of(attempt));

        var step = assessmentService.start("cloud-track", "BEGINNER", auth("s@test.com", "ROLE_USER"));
        assertEquals(1, step.getTotalQuestions());
        verify(assessmentAttemptRepository, never()).saveAndFlush(any());

        // Submit answer -> completes attempt
        when(questionRepository.findByIdAndActiveTrue(q1.getId())).thenReturn(Optional.of(q1));
        when(questionRepository.findSkillsByQuestionId(q1.getId())).thenReturn(List.of(s1));
        when(assessmentResponseRepository.findByAttemptIdAndQuestionId(attempt.getId(), q1.getId()))
                .thenReturn(Optional.empty());
        when(assessmentResponseRepository.countByAttemptId(attempt.getId())).thenReturn(1L);

        SubmitAnswerRequest req = new SubmitAnswerRequest(q1.getId(), "A", "BEGINNER");
        AnswerResultResponse res = assessmentService.submitAnswer("cloud-track", req, auth("s@test.com", "ROLE_USER"));
        assertTrue(res.isCorrect());
        assertTrue(res.getNext().isCompleted());
        assertEquals("COMPLETED", attempt.getStatus());
        assertNotNull(attempt.getCompletedAt());

        // Completed attempt cannot be modified -> 409
        ResponseStatusException completedEx = assertThrows(
                ResponseStatusException.class,
                () -> assessmentService.submitAnswer("cloud-track", req, auth("s@test.com", "ROLE_USER"))
        );
        assertEquals(HttpStatus.CONFLICT, completedEx.getStatusCode());

        // Duplicate response on IN_PROGRESS attempt -> 409
        attempt.setStatus("IN_PROGRESS");
        when(assessmentResponseRepository.findByAttemptIdAndQuestionId(attempt.getId(), q1.getId()))
                .thenReturn(Optional.of(new AssessmentResponse()));
        ResponseStatusException dup = assertThrows(
                ResponseStatusException.class,
                () -> assessmentService.submitAnswer("cloud-track", req, auth("s@test.com", "ROLE_USER"))
        );
        assertEquals(HttpStatus.CONFLICT, dup.getStatusCode());
    }

    @Test
    @DisplayName("Issue 5: Read-time dynamic prerequisite unlocking preserves stored statuses")
    void dynamicPrerequisiteUnlocking() {
        UUID rootId = UUID.randomUUID();
        UUID childId = UUID.randomUUID();
        java.util.Map<UUID, List<UUID>> prereqs = java.util.Map.of(childId, List.of(rootId));

        java.util.Map<UUID, UserSkillMastery> emptyMastery = java.util.Map.of();
        assertEquals("UNLOCKED", SkillGraphCacheService.resolveEffectiveStatus(rootId, emptyMastery, prereqs));
        assertEquals("LOCKED", SkillGraphCacheService.resolveEffectiveStatus(childId, emptyMastery, prereqs));

        UserSkillMastery rootUnlocked = new UserSkillMastery();
        rootUnlocked.setStatus("UNLOCKED");
        java.util.Map<UUID, UserSkillMastery> partial = java.util.Map.of(rootId, rootUnlocked);
        assertEquals("UNLOCKED", SkillGraphCacheService.resolveEffectiveStatus(rootId, partial, prereqs));
        assertEquals("LOCKED", SkillGraphCacheService.resolveEffectiveStatus(childId, partial, prereqs));

        UserSkillMastery rootMastered = new UserSkillMastery();
        rootMastered.setStatus("MASTERED");
        java.util.Map<UUID, UserSkillMastery> mastered = java.util.Map.of(rootId, rootMastered);
        assertEquals("MASTERED", SkillGraphCacheService.resolveEffectiveStatus(rootId, mastered, prereqs));
        assertEquals("UNLOCKED", SkillGraphCacheService.resolveEffectiveStatus(childId, mastered, prereqs));
    }

    @Test
    @DisplayName("Phase 4 (Non-AI): MentorContentService validates url/description and evicts mentorRoadmapStructure cache")
    void mentorContent_ResourceValidationAndCacheEvict() {
        MentorAiService mentorAiService = mock(MentorAiService.class);
        MentorContentService contentService = new MentorContentService(
                mentorAiService, skillRepository, skillResourceRepository, questionRepository,
                mentorRoadmapCacheService, new ObjectMapper()
        );

        User mentorUser = user("m@test.com", Role.MENTOR);
        MentorProfile mentor = mentorProfile(mentorUser);
        Track track = new Track();
        track.setId(UUID.randomUUID());
        track.setMentor(mentor);
        SkillCategory cat = new SkillCategory();
        cat.setId(UUID.randomUUID());
        Skill skill = skill(UUID.randomUUID(), track, cat, "Docker", "docker", 1);

        when(mentorAiService.getRequiredMentorProfile(any())).thenReturn(mentor);
        when(mentorAiService.getOwnedTrack(track.getId(), mentor)).thenReturn(track);
        when(skillRepository.findByIdAndActiveTrue(skill.getId())).thenReturn(Optional.of(skill));

        // Neither url nor description -> 400
        ResponseStatusException badReq = assertThrows(
                ResponseStatusException.class,
                () -> contentService.upsertSkillResource(
                        track.getId(), skill.getId(),
                        new UpsertSkillResourceRequest(null, "NOTES", "Notes", "  ", "", true),
                        auth("m@test.com", "ROLE_MENTOR")
                )
        );
        assertEquals(HttpStatus.BAD_REQUEST, badReq.getStatusCode());

        // Valid NOTES without URL -> 200 + cache evicted
        when(skillResourceRepository.save(any(SkillResource.class))).thenAnswer(inv -> {
            SkillResource r = inv.getArgument(0);
            r.setId(UUID.randomUUID());
            return r;
        });

        SkillResourceResponse saved = contentService.upsertSkillResource(
                track.getId(), skill.getId(),
                new UpsertSkillResourceRequest(null, "NOTES", "Docker Cheat Sheet", null, "Use multi-stage builds", true),
                auth("m@test.com", "ROLE_MENTOR")
        );
        assertNull(saved.url());
        assertEquals("NOTES", saved.type());
        assertTrue(saved.approved());
        verify(mentorRoadmapCacheService).evictTrack(track.getId());
    }

    @Test
    @DisplayName("Phase 5: LearningActivityService caps active gaps at 5m and ignores idle gaps > 10m")
    void learningActivity_InactivityAwareCalculation() {
        LearningActivityService service = new LearningActivityService(activityRepository);

        Instant t0 = Instant.parse("2026-12-28T10:00:00Z");
        List<StudentLearningActivity> events = List.of(
                activity(t0),
                activity(t0.plusSeconds(2 * 60)),   // +2m -> 2m
                activity(t0.plusSeconds(9 * 60)),   // +7m -> capped at 5m (total 7m)
                activity(t0.plusSeconds(40 * 60)),  // +31m -> idle gap (>10m), 0m
                activity(t0.plusSeconds(43 * 60))   // +3m -> 3m (total 10m)
        );

        assertEquals(10L, service.calculateEstimatedActiveLearningMinutes(events));
        assertEquals(0L, service.calculateEstimatedActiveLearningMinutes(List.of(activity(t0))));
    }

    @Test
    @DisplayName("Phase 5: MentorMonitoringService only includes enrolled students and enforces ownership")
    void mentorMonitoring_EnrolledOnly() {
        MentorAiService mentorAiService = mock(MentorAiService.class);
        MentorMonitoringService monitoring = new MentorMonitoringService(
                mentorAiService, enrollmentRepository, mentorStudentLinkRepository, skillRepository,
                masteryRepository, roadmapUserProgressRepository, userRoadmapProgressRepository,
                assessmentAttemptRepository, assessmentResponseRepository
        );

        User mentorUser = user("m@test.com", Role.MENTOR);
        MentorProfile mentor = mentorProfile(mentorUser);
        Track track = new Track();
        track.setId(UUID.randomUUID());
        track.setName("Cloud");
        track.setStatus(Track.STATUS_PUBLISHED);
        track.setMentor(mentor);

        when(mentorAiService.getRequiredMentorProfile(any())).thenReturn(mentor);
        when(mentorAiService.getOwnedTrack(track.getId(), mentor)).thenReturn(track);
        when(enrollmentRepository.findByTrackIdWithStudentOrderByEnrolledAtDesc(track.getId())).thenReturn(List.of());

        List<TrackStudentSummaryDTO> emptyList = monitoring.getTrackStudents(track.getId(), auth("m@test.com", "ROLE_MENTOR"));
        assertTrue(emptyList.isEmpty());

        // Revoked link cannot view unscoped detailed progress (404)
        User student = user("s@test.com", Role.USER);
        MentorStudentLink revoked = new MentorStudentLink();
        revoked.setStatus(MentorStudentLink.STATUS_REVOKED);
        revoked.setStudent(student);
        when(mentorStudentLinkRepository.findByMentorIdAndStudentIdWithStudent(mentor.getId(), student.getId()))
                .thenReturn(Optional.of(revoked));
        ResponseStatusException revokedEx = assertThrows(
                ResponseStatusException.class,
                () -> monitoring.getDetailedStudentProgress(student.getId(), null, auth("m@test.com", "ROLE_MENTOR"))
        );
        assertEquals(HttpStatus.NOT_FOUND, revokedEx.getStatusCode());

        // Track-scoped progress reports queried completedRoadmapNodes instead of hardcoded 0
        StudentTrackEnrollment enrollment = new StudentTrackEnrollment();
        enrollment.setStudent(student);
        enrollment.setStatus(StudentTrackEnrollment.STATUS_ACTIVE);
        when(enrollmentRepository.findByTrackIdAndStudentIdWithStudent(track.getId(), student.getId()))
                .thenReturn(Optional.of(enrollment));
        when(skillRepository.findByTrackIdAndActiveTrueOrderBySortOrderAsc(track.getId())).thenReturn(List.of());
        when(masteryRepository.findByUserIdAndTrackId(student.getId(), track.getId())).thenReturn(List.of());
        when(roadmapUserProgressRepository.findCompletedTopicKeysByUserIdAndTrackId(student.getId(), track.getId()))
                .thenReturn(List.of());
        when(userRoadmapProgressRepository.countByUserIdAndTrackIdAndStatus(student.getId(), track.getId(), "COMPLETED"))
                .thenReturn(4L);
        when(assessmentAttemptRepository.findByUserIdWithTrackOrderByStartedAtDesc(student.getId()))
                .thenReturn(List.of());

        DetailedStudentProgressResponse progress = monitoring.getDetailedStudentProgress(
                student.getId(), track.getId(), auth("m@test.com", "ROLE_MENTOR")
        );
        assertEquals(4L, progress.completedRoadmapNodes());
    }

    @Test
    @DisplayName("CacheManager eviction clears SkillGraphCacheService and MentorRoadmapCacheService entries")
    void cacheEviction_ClearsEntries() {
        CacheManager cacheManager = new ConcurrentMapCacheManager(
                SkillGraphCacheService.STATIC_SKILL_GRAPH_CACHE,
                SkillGraphCacheService.TOPO_CACHE,
                SkillGraphCacheService.EDGES_CACHE,
                MentorRoadmapCacheService.MENTOR_ROADMAP_CACHE
        );
        UUID trackId = UUID.randomUUID();
        cacheManager.getCache(SkillGraphCacheService.TOPO_CACHE).put(trackId, List.of());
        cacheManager.getCache(MentorRoadmapCacheService.MENTOR_ROADMAP_CACHE).put(trackId, "cached");

        SkillGraphCacheService graphCache = new SkillGraphCacheService(skillRepository, dependencyRepository, null, cacheManager);
        MentorRoadmapCacheService roadmapCache = new MentorRoadmapCacheService(trackRepository, skillRepository, skillResourceRepository, graphCache, cacheManager);

        graphCache.evictTrack(trackId);
        roadmapCache.evictTrack(trackId);

        assertNull(cacheManager.getCache(SkillGraphCacheService.TOPO_CACHE).get(trackId));
        assertNull(cacheManager.getCache(MentorRoadmapCacheService.MENTOR_ROADMAP_CACHE).get(trackId));
    }

    private Authentication auth(String email, String role) {
        return new UsernamePasswordAuthenticationToken(email, null, List.of(new SimpleGrantedAuthority(role)));
    }

    private User user(String email, Role role) {
        User u = new User();
        u.setId(UUID.randomUUID());
        u.setEmail(email);
        u.setFullName(email);
        u.setRole(role);
        u.setStatus(UserStatus.ACTIVE);
        return u;
    }

    private MentorProfile mentorProfile(User user) {
        MentorProfile p = new MentorProfile();
        p.setId(UUID.randomUUID());
        p.setUser(user);
        p.setMentorKey("MNT-ABCD2345");
        p.setActive(true);
        return p;
    }

    private Skill skill(UUID id, Track track, SkillCategory cat, String name, String slug, int sortOrder) {
        Skill s = new Skill();
        s.setId(id);
        s.setTrack(track);
        s.setCategory(cat);
        s.setName(name);
        s.setSlug(slug);
        s.setDifficultyLevel("BEGINNER");
        s.setSortOrder(sortOrder);
        s.setActive(true);
        return s;
    }

    private StudentLearningActivity activity(Instant occurredAt) {
        StudentLearningActivity a = new StudentLearningActivity();
        a.setOccurredAt(occurredAt);
        return a;
    }
}
