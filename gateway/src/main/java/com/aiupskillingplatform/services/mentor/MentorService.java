package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.*;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.util.*;

@Service
@RequiredArgsConstructor
public class MentorService {

    private static final String MENTOR_KEY_PREFIX = "MNT-";
    private static final String MENTOR_KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int MENTOR_KEY_RANDOM_LENGTH = 8;
    private static final int MAX_KEY_GENERATION_ATTEMPTS = 10;
    private static final String STATUS_COMPLETED = "COMPLETED";
    private static final String STATUS_LOCKED = "LOCKED";

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final MentorProfileRepository mentorProfileRepository;
    private final MentorStudentLinkRepository mentorStudentLinkRepository;
    private final UserRepository userRepository;
    private final AssessmentAttemptRepository assessmentAttemptRepository;
    private final AssessmentResponseRepository assessmentResponseRepository;
    private final RoadmapUserProgressRepository roadmapUserProgressRepository;
    private final UserRoadmapProgressRepository userRoadmapProgressRepository;
    private final UserSkillMasteryRepository userSkillMasteryRepository;

    public record ProfileResult(MentorProfileResponse profile, boolean created) {}

    @Transactional
    public ProfileResult createOrGetProfile(Authentication authentication) {
        User mentorUser = getAuthenticatedUser(authentication);

        Optional<MentorProfile> existing = mentorProfileRepository.findByUserId(mentorUser.getId());
        if (existing.isPresent()) {
            return new ProfileResult(toProfileResponse(existing.get()), false);
        }

        String mentorKey = generateUniqueMentorKey();
        MentorProfile profile = new MentorProfile();
        profile.setUser(mentorUser);
        profile.setMentorKey(mentorKey);
        profile.setActive(true);

        try {
            MentorProfile saved = mentorProfileRepository.saveAndFlush(profile);
            return new ProfileResult(toProfileResponse(saved), true);
        } catch (DataIntegrityViolationException ex) {
            return mentorProfileRepository.findByUserId(mentorUser.getId())
                    .map(p -> new ProfileResult(toProfileResponse(p), false))
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.CONFLICT,
                            "Unable to generate a unique mentor key. Please retry."
                    ));
        }
    }

    @Transactional(readOnly = true)
    public MentorProfileResponse getProfile(Authentication authentication) {
        User mentorUser = getAuthenticatedUser(authentication);
        MentorProfile profile = getRequiredMentorProfile(mentorUser.getId());
        return toProfileResponse(profile);
    }

    @Transactional
    public JoinMentorResponse joinMentor(JoinMentorRequest request, Authentication authentication) {
        User student = getAuthenticatedUser(authentication);
        String normalizedKey = request.mentorKey().trim().toUpperCase(Locale.ROOT);

        MentorProfile mentorProfile = mentorProfileRepository.findByMentorKeyWithUser(normalizedKey)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Mentor key not found"
                ));

        if (!mentorProfile.isActive() || mentorProfile.getUser().getStatus() != UserStatus.ACTIVE) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "This mentor is currently inactive and cannot accept new students"
            );
        }

        if (mentorProfile.getUser().getId().equals(student.getId())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "A mentor cannot join themselves as a student"
            );
        }

        Optional<MentorStudentLink> existingLink =
                mentorStudentLinkRepository.findByMentorIdAndStudentId(mentorProfile.getId(), student.getId());

        if (existingLink.isPresent()) {
            String existingStatus = existingLink.get().getStatus();
            if (MentorStudentLink.STATUS_REVOKED.equalsIgnoreCase(existingStatus)) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "Your association with this mentor has been revoked and cannot be rejoined"
                );
            }
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "You are already connected to this mentor"
            );
        }

        MentorStudentLink link = new MentorStudentLink();
        link.setMentor(mentorProfile);
        link.setStudent(student);
        link.setStatus(MentorStudentLink.STATUS_ACTIVE);

        MentorStudentLink saved = mentorStudentLinkRepository.save(link);

        return new JoinMentorResponse(
                saved.getId(),
                mentorProfile.getId(),
                mentorProfile.getUser().getFullName(),
                student.getId(),
                saved.getStatus(),
                saved.getLinkedAt()
        );
    }

    @Transactional(readOnly = true)
    public List<MentorStudentSummaryDTO> getStudents(Authentication authentication) {
        User mentorUser = getAuthenticatedUser(authentication);
        MentorProfile mentorProfile = getRequiredMentorProfile(mentorUser.getId());

        List<MentorStudentLink> links =
                mentorStudentLinkRepository.findByMentorIdWithStudentOrderByLinkedAtDesc(mentorProfile.getId());

        if (links.isEmpty()) {
            return List.of();
        }

        List<UUID> studentIds = links.stream()
                .map(link -> link.getStudent().getId())
                .toList();

        StudentIrtStats stats = loadCompletedIrtStats(studentIds);

        return links.stream()
                .map(link -> {
                    User student = link.getStudent();
                    UUID studentId = student.getId();
                    return new MentorStudentSummaryDTO(
                            studentId,
                            student.getFullName(),
                            student.getEmail(),
                            student.getUsername(),
                            student.getStatus() != null ? student.getStatus().name() : null,
                            link.getStatus(),
                            link.getLinkedAt(),
                            stats.latestScoreByStudent().get(studentId),
                            stats.completedCountByStudent().getOrDefault(studentId, 0L)
                    );
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public MentorStudentDetailDTO getStudentDetail(UUID studentId, Authentication authentication) {
        User mentorUser = getAuthenticatedUser(authentication);
        MentorProfile mentorProfile = getRequiredMentorProfile(mentorUser.getId());

        MentorStudentLink link = mentorStudentLinkRepository
                .findByMentorIdAndStudentIdWithStudent(mentorProfile.getId(), studentId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Student is not connected to this mentor"
                ));

        User student = link.getStudent();
        List<AssessmentAttempt> attempts =
                assessmentAttemptRepository.findByUserIdWithTrackOrderByStartedAtDesc(studentId);

        Map<UUID, Long> correctCountByAttempt = loadCorrectCounts(
                attempts.stream().map(AssessmentAttempt::getId).toList()
        );

        List<StudentIrtAttemptDTO> attemptDTOs = attempts.stream()
                .map(attempt -> toAttemptDTO(attempt, correctCountByAttempt.getOrDefault(attempt.getId(), 0L)))
                .toList();

        Double latestIrtScore = attemptDTOs.stream()
                .filter(dto -> STATUS_COMPLETED.equalsIgnoreCase(dto.status()) && dto.score() != null)
                .max(Comparator.comparing(
                        dto -> dto.completedAt() != null ? dto.completedAt() : dto.startedAt(),
                        Comparator.nullsFirst(Comparator.naturalOrder())
                ))
                .map(StudentIrtAttemptDTO::score)
                .orElse(null);

        StudentProgressSummaryDTO progressSummary = new StudentProgressSummaryDTO(
                roadmapUserProgressRepository.countByUserId(studentId),
                userRoadmapProgressRepository.countByUserIdAndStatus(studentId, STATUS_COMPLETED),
                userSkillMasteryRepository.countByUserIdAndStatusIgnoreCaseNot(studentId, STATUS_LOCKED)
        );

        return new MentorStudentDetailDTO(
                student.getId(),
                student.getFullName(),
                student.getEmail(),
                student.getUsername(),
                student.getProfilePictureUrl(),
                student.getBio(),
                student.getStatus() != null ? student.getStatus().name() : null,
                link.getStatus(),
                link.getLinkedAt(),
                latestIrtScore,
                attemptDTOs,
                progressSummary
        );
    }

    @Transactional(readOnly = true)
    public MentorDashboardResponse getDashboard(Authentication authentication) {
        User mentorUser = getAuthenticatedUser(authentication);
        MentorProfile mentorProfile = getRequiredMentorProfile(mentorUser.getId());

        List<MentorStudentLink> links =
                mentorStudentLinkRepository.findByMentorIdWithStudentOrderByLinkedAtDesc(mentorProfile.getId());

        long totalStudents = links.size();
        long activeStudents = links.stream()
                .filter(link -> MentorStudentLink.STATUS_ACTIVE.equalsIgnoreCase(link.getStatus())
                        && link.getStudent().getStatus() == UserStatus.ACTIVE)
                .count();

        if (links.isEmpty()) {
            return new MentorDashboardResponse(0, 0, null, 0, 0, 0);
        }

        List<UUID> studentIds = links.stream()
                .map(link -> link.getStudent().getId())
                .toList();

        StudentIrtStats stats = loadCompletedIrtStats(studentIds);

        long studentsCompletedIrt = stats.completedCountByStudent().size();
        long studentsNotAttemptedIrt = Math.max(0, totalStudents - studentsCompletedIrt);

        Collection<Double> latestScores = stats.latestScoreByStudent().values();
        long studentsIncludedInAverage = latestScores.size();
        Double averageIrtScore = studentsIncludedInAverage == 0
                ? null
                : roundTwoDecimals(
                        latestScores.stream().mapToDouble(Double::doubleValue).average().orElse(0.0)
                );

        return new MentorDashboardResponse(
                totalStudents,
                activeStudents,
                averageIrtScore,
                studentsIncludedInAverage,
                studentsCompletedIrt,
                studentsNotAttemptedIrt
        );
    }

    private StudentIrtStats loadCompletedIrtStats(Collection<UUID> studentIds) {
        if (studentIds.isEmpty()) {
            return new StudentIrtStats(Map.of(), Map.of());
        }

        List<AssessmentAttempt> completedAttempts =
                assessmentAttemptRepository.findByUserIdInAndStatusOrderByCompletedAtDescStartedAtDesc(
                        studentIds,
                        STATUS_COMPLETED
                );

        if (completedAttempts.isEmpty()) {
            return new StudentIrtStats(Map.of(), Map.of());
        }

        Map<UUID, Long> correctCountByAttempt = loadCorrectCounts(
                completedAttempts.stream().map(AssessmentAttempt::getId).toList()
        );

        Map<UUID, Long> completedCountByStudent = new HashMap<>();
        Map<UUID, Double> latestScoreByStudent = new HashMap<>();

        // Attempts are ordered by completedAt DESC, startedAt DESC, so the first valid one per student is the latest.
        for (AssessmentAttempt attempt : completedAttempts) {
            UUID studentId = attempt.getUser().getId();
            completedCountByStudent.merge(studentId, 1L, Long::sum);

            if (!latestScoreByStudent.containsKey(studentId)) {
                Double score = calculateScore(
                        attempt.getTotalQuestions(),
                        correctCountByAttempt.getOrDefault(attempt.getId(), 0L)
                );
                if (score != null) {
                    latestScoreByStudent.put(studentId, score);
                }
            }
        }

        return new StudentIrtStats(latestScoreByStudent, completedCountByStudent);
    }

    private Map<UUID, Long> loadCorrectCounts(Collection<UUID> attemptIds) {
        if (attemptIds.isEmpty()) {
            return Map.of();
        }
        List<AssessmentResponseRepository.AttemptCorrectCount> counts =
                assessmentResponseRepository.countCorrectByAttemptIds(attemptIds);

        Map<UUID, Long> map = new HashMap<>();
        for (AssessmentResponseRepository.AttemptCorrectCount row : counts) {
            map.put(row.getAttemptId(), row.getCorrectCount());
        }
        return map;
    }

    private StudentIrtAttemptDTO toAttemptDTO(AssessmentAttempt attempt, long correctCount) {
        Double score = STATUS_COMPLETED.equalsIgnoreCase(attempt.getStatus())
                ? calculateScore(attempt.getTotalQuestions(), correctCount)
                : null;

        return new StudentIrtAttemptDTO(
                attempt.getId(),
                attempt.getTrack().getId(),
                attempt.getTrack().getName(),
                attempt.getStatus(),
                attempt.getTotalQuestions(),
                attempt.getAnsweredQuestions(),
                correctCount,
                score,
                attempt.getStartedAt(),
                attempt.getCompletedAt()
        );
    }

    private Double calculateScore(Integer totalQuestions, long correctCount) {
        if (totalQuestions == null || totalQuestions <= 0) {
            return null;
        }
        return roundTwoDecimals((correctCount * 100.0) / totalQuestions);
    }

    private double roundTwoDecimals(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    private MentorProfile getRequiredMentorProfile(UUID userId) {
        return mentorProfileRepository.findByUserId(userId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Mentor profile not found. Create a mentor profile first via POST /api/mentor/profile"
                ));
    }

    private User getAuthenticatedUser(Authentication authentication) {
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authenticated user not found"));
    }

    private String generateUniqueMentorKey() {
        for (int attempt = 0; attempt < MAX_KEY_GENERATION_ATTEMPTS; attempt++) {
            String candidate = generateCandidateKey();
            if (!mentorProfileRepository.existsByMentorKey(candidate)) {
                return candidate;
            }
        }
        throw new ResponseStatusException(
                HttpStatus.INTERNAL_SERVER_ERROR,
                "Failed to generate a unique mentor key. Please try again."
        );
    }

    private String generateCandidateKey() {
        StringBuilder sb = new StringBuilder(MENTOR_KEY_PREFIX.length() + MENTOR_KEY_RANDOM_LENGTH);
        sb.append(MENTOR_KEY_PREFIX);
        for (int i = 0; i < MENTOR_KEY_RANDOM_LENGTH; i++) {
            int idx = SECURE_RANDOM.nextInt(MENTOR_KEY_ALPHABET.length());
            sb.append(MENTOR_KEY_ALPHABET.charAt(idx));
        }
        return sb.toString();
    }

    private MentorProfileResponse toProfileResponse(MentorProfile profile) {
        return new MentorProfileResponse(
                profile.getId(),
                profile.getUser().getId(),
                profile.getMentorKey(),
                profile.isActive(),
                profile.getCreatedAt(),
                profile.getUpdatedAt()
        );
    }

    private record StudentIrtStats(
            Map<UUID, Double> latestScoreByStudent,
            Map<UUID, Long> completedCountByStudent
    ) {}
}
