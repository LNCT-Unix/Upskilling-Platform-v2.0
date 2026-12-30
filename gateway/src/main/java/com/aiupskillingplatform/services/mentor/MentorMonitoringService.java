package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.repositories.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class MentorMonitoringService {

    private static final String STATUS_COMPLETED = "COMPLETED";
    private static final String STATUS_MASTERED = "MASTERED";
    private static final String STATUS_LOCKED = "LOCKED";

    private final MentorAiService mentorAiService;
    private final StudentTrackEnrollmentRepository enrollmentRepository;
    private final MentorStudentLinkRepository mentorStudentLinkRepository;
    private final SkillRepository skillRepository;
    private final UserSkillMasteryRepository masteryRepository;
    private final RoadmapUserProgressRepository roadmapUserProgressRepository;
    private final UserRoadmapProgressRepository userRoadmapProgressRepository;
    private final AssessmentAttemptRepository assessmentAttemptRepository;
    private final AssessmentResponseRepository assessmentResponseRepository;

    public List<TrackStudentSummaryDTO> getTrackStudents(UUID trackId, Authentication authentication) {
        MentorProfile mentor = mentorAiService.getRequiredMentorProfile(authentication);
        mentorAiService.getOwnedTrack(trackId, mentor);

        List<StudentTrackEnrollment> enrollments =
                enrollmentRepository.findByTrackIdWithStudentOrderByEnrolledAtDesc(trackId);
        if (enrollments.isEmpty()) {
            return List.of();
        }

        int totalSkills = skillRepository.findByTrackIdAndActiveTrueOrderBySortOrderAsc(trackId).size();
        List<UUID> studentIds = enrollments.stream().map(e -> e.getStudent().getId()).toList();
        Map<UUID, Double> latestIrtByStudent = loadLatestTrackIrtByStudent(studentIds, trackId);

        List<TrackStudentSummaryDTO> result = new ArrayList<>(enrollments.size());
        for (StudentTrackEnrollment enrollment : enrollments) {
            User student = enrollment.getStudent();
            UUID studentId = student.getId();
            int completed = countCompletedSkills(masteryRepository.findByUserIdAndTrackId(studentId, trackId));
            int pending = Math.max(0, totalSkills - completed);
            double pct = totalSkills > 0 ? MentorService.roundTwoDecimals((completed * 100.0) / totalSkills) : 0.0;

            result.add(new TrackStudentSummaryDTO(
                    studentId,
                    student.getFullName(),
                    student.getEmail(),
                    student.getUsername(),
                    enrollment.getStatus(),
                    enrollment.getEnrolledAt(),
                    completed,
                    pending,
                    totalSkills,
                    pct,
                    latestIrtByStudent.get(studentId)
            ));
        }
        return result;
    }

    public DetailedStudentProgressResponse getDetailedStudentProgress(
            UUID studentId,
            UUID trackId,
            Authentication authentication
    ) {
        MentorProfile mentor = mentorAiService.getRequiredMentorProfile(authentication);

        MentorStudentLink link = mentorStudentLinkRepository
                .findByMentorIdAndStudentIdWithStudent(mentor.getId(), studentId)
                .orElse(null);

        if (trackId != null) {
            return getTrackScopedProgress(mentor, trackId, studentId, link);
        }

        if (link == null || !MentorStudentLink.STATUS_ACTIVE.equalsIgnoreCase(link.getStatus())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Student is not connected to this mentor");
        }

        User student = link.getStudent();
        List<UserSkillMastery> masteries = masteryRepository.findByUserIdOrderByMasteryScoreDesc(studentId);
        int completed = countCompletedSkills(masteries);
        int totalSkills = masteries.size();
        int pending = Math.max(0, totalSkills - completed);
        double pct = totalSkills > 0 ? MentorService.roundTwoDecimals((completed * 100.0) / totalSkills) : 0.0;

        List<DetailedStudentProgressResponse.SkillMasteryItem> masteryItems = masteries.stream()
                .map(m -> toSkillMasteryItem(m.getSkill(), m))
                .toList();

        List<AssessmentAttempt> attempts = assessmentAttemptRepository.findByUserIdWithTrackOrderByStartedAtDesc(studentId);
        List<StudentIrtAttemptDTO> attemptDTOs = toAttemptDTOs(attempts);

        return new DetailedStudentProgressResponse(
                student.getId(),
                student.getFullName(),
                student.getEmail(),
                student.getUsername(),
                student.getProfilePictureUrl(),
                student.getBio(),
                student.getStatus() != null ? student.getStatus().name() : null,
                link.getStatus(),
                link.getLinkedAt(),
                null,
                null,
                null,
                null,
                totalSkills,
                completed,
                pending,
                pct,
                masteryRepository.countByUserIdAndStatusIgnoreCaseNot(studentId, STATUS_LOCKED),
                roadmapUserProgressRepository.countByUserId(studentId),
                userRoadmapProgressRepository.countByUserIdAndStatus(studentId, STATUS_COMPLETED),
                extractLatestIrtScore(attemptDTOs),
                masteryItems,
                attemptDTOs
        );
    }

    private DetailedStudentProgressResponse getTrackScopedProgress(
            MentorProfile mentor,
            UUID trackId,
            UUID studentId,
            MentorStudentLink link
    ) {
        Track track = mentorAiService.getOwnedTrack(trackId, mentor);
        StudentTrackEnrollment enrollment = enrollmentRepository
                .findByTrackIdAndStudentIdWithStudent(trackId, studentId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Student is not enrolled in this track"
                ));

        User student = enrollment.getStudent();
        List<Skill> trackSkills = skillRepository.findByTrackIdAndActiveTrueOrderBySortOrderAsc(trackId);
        Map<UUID, UserSkillMastery> masteryMap = new HashMap<>();
        for (UserSkillMastery m : masteryRepository.findByUserIdAndTrackId(studentId, trackId)) {
            if (m.getSkill() != null) {
                masteryMap.put(m.getSkill().getId(), m);
            }
        }

        List<DetailedStudentProgressResponse.SkillMasteryItem> skillItems = new ArrayList<>(trackSkills.size());
        int completedCount = 0;
        long unlockedCount = 0;
        for (Skill skill : trackSkills) {
            UserSkillMastery m = masteryMap.get(skill.getId());
            String status = m != null && m.getStatus() != null ? m.getStatus() : STATUS_LOCKED;
            if (isSkillCompleted(status)) {
                completedCount++;
            }
            if (!STATUS_LOCKED.equalsIgnoreCase(status)) {
                unlockedCount++;
            }
            skillItems.add(toSkillMasteryItem(skill, m));
        }

        int totalSkills = trackSkills.size();
        int pendingCount = Math.max(0, totalSkills - completedCount);
        double pct = totalSkills > 0 ? MentorService.roundTwoDecimals((completedCount * 100.0) / totalSkills) : 0.0;

        long completedTopics = roadmapUserProgressRepository
                .findCompletedTopicKeysByUserIdAndTrackId(studentId, trackId)
                .size();
        long completedNodes = userRoadmapProgressRepository
                .countByUserIdAndTrackIdAndStatus(studentId, trackId, STATUS_COMPLETED);

        List<AssessmentAttempt> attempts = assessmentAttemptRepository.findByUserIdWithTrackOrderByStartedAtDesc(studentId)
                .stream()
                .filter(a -> a.getTrack() != null && trackId.equals(a.getTrack().getId()))
                .toList();
        List<StudentIrtAttemptDTO> attemptDTOs = toAttemptDTOs(attempts);

        return new DetailedStudentProgressResponse(
                student.getId(),
                student.getFullName(),
                student.getEmail(),
                student.getUsername(),
                student.getProfilePictureUrl(),
                student.getBio(),
                student.getStatus() != null ? student.getStatus().name() : null,
                link != null ? link.getStatus() : null,
                link != null ? link.getLinkedAt() : null,
                track.getId(),
                track.getName(),
                enrollment.getStatus(),
                enrollment.getEnrolledAt(),
                totalSkills,
                completedCount,
                pendingCount,
                pct,
                unlockedCount,
                completedTopics,
                completedNodes,
                extractLatestIrtScore(attemptDTOs),
                skillItems,
                attemptDTOs
        );
    }

    private DetailedStudentProgressResponse.SkillMasteryItem toSkillMasteryItem(Skill skill, UserSkillMastery m) {
        return new DetailedStudentProgressResponse.SkillMasteryItem(
                skill.getId(),
                skill.getName(),
                skill.getSlug(),
                skill.getDifficultyLevel(),
                m != null && m.getStatus() != null ? m.getStatus() : STATUS_LOCKED,
                m != null ? m.getMasteryScore() : 0.0,
                m != null ? m.getUpdatedAt() : null
        );
    }

    private Map<UUID, Double> loadLatestTrackIrtByStudent(Collection<UUID> studentIds, UUID trackId) {
        if (studentIds.isEmpty()) return Map.of();
        List<AssessmentAttempt> attempts = assessmentAttemptRepository
                .findByUserIdInAndStatusOrderByCompletedAtDescStartedAtDesc(studentIds, STATUS_COMPLETED)
                .stream()
                .filter(a -> a.getTrack() != null && trackId.equals(a.getTrack().getId()))
                .toList();

        if (attempts.isEmpty()) return Map.of();
        Map<UUID, Long> correctCounts = MentorService.loadCorrectCounts(
                assessmentResponseRepository,
                attempts.stream().map(AssessmentAttempt::getId).toList()
        );
        Map<UUID, Double> latest = new HashMap<>();
        for (AssessmentAttempt a : attempts) {
            UUID studentId = a.getUser().getId();
            if (!latest.containsKey(studentId)) {
                Double score = MentorService.calculateScore(a.getTotalQuestions(), correctCounts.getOrDefault(a.getId(), 0L));
                if (score != null) {
                    latest.put(studentId, score);
                }
            }
        }
        return latest;
    }

    private List<StudentIrtAttemptDTO> toAttemptDTOs(List<AssessmentAttempt> attempts) {
        if (attempts.isEmpty()) return List.of();
        Map<UUID, Long> correctCounts = MentorService.loadCorrectCounts(
                assessmentResponseRepository,
                attempts.stream().map(AssessmentAttempt::getId).toList()
        );
        return attempts.stream().map(a -> {
            long correct = correctCounts.getOrDefault(a.getId(), 0L);
            Double score = STATUS_COMPLETED.equalsIgnoreCase(a.getStatus())
                    ? MentorService.calculateScore(a.getTotalQuestions(), correct)
                    : null;
            return new StudentIrtAttemptDTO(
                    a.getId(),
                    a.getTrack().getId(),
                    a.getTrack().getName(),
                    a.getStatus(),
                    a.getTotalQuestions(),
                    a.getAnsweredQuestions(),
                    correct,
                    score,
                    a.getStartedAt(),
                    a.getCompletedAt()
            );
        }).toList();
    }

    private Double extractLatestIrtScore(List<StudentIrtAttemptDTO> attemptDTOs) {
        return attemptDTOs.stream()
                .filter(dto -> STATUS_COMPLETED.equalsIgnoreCase(dto.status()) && dto.score() != null)
                .max(Comparator.comparing(
                        dto -> dto.completedAt() != null ? dto.completedAt() : dto.startedAt(),
                        Comparator.nullsFirst(Comparator.naturalOrder())
                ))
                .map(StudentIrtAttemptDTO::score)
                .orElse(null);
    }

    private int countCompletedSkills(List<UserSkillMastery> masteries) {
        int count = 0;
        for (UserSkillMastery m : masteries) {
            if (isSkillCompleted(m.getStatus())) {
                count++;
            }
        }
        return count;
    }

    private boolean isSkillCompleted(String status) {
        return STATUS_MASTERED.equalsIgnoreCase(status) || STATUS_COMPLETED.equalsIgnoreCase(status);
    }
}
