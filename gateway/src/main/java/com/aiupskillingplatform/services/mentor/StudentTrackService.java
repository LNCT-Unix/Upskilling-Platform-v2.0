package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.dto.mentor.StudentTrackDiscoveryDTO;
import com.aiupskillingplatform.dto.mentor.StudentTrackEnrollmentResponse;
import com.aiupskillingplatform.entities.MentorStudentLink;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.StudentTrackEnrollment;
import com.aiupskillingplatform.entities.Track;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.MentorStudentLinkRepository;
import com.aiupskillingplatform.repositories.SkillRepository;
import com.aiupskillingplatform.repositories.StudentTrackEnrollmentRepository;
import com.aiupskillingplatform.repositories.TrackRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

@Service
@RequiredArgsConstructor
public class StudentTrackService {

    private static final String ENROLLED = "ENROLLED";
    private static final String NOT_ENROLLED = "NOT_ENROLLED";

    private final UserRepository userRepository;
    private final MentorStudentLinkRepository mentorStudentLinkRepository;
    private final TrackRepository trackRepository;
    private final StudentTrackEnrollmentRepository enrollmentRepository;
    private final SkillRepository skillRepository;

    public record EnrollmentResult(StudentTrackEnrollmentResponse response, boolean created) {}

    @Transactional(readOnly = true)
    public List<StudentTrackDiscoveryDTO> discoverTracks(Authentication authentication) {
        User student = getAuthenticatedStudent(authentication);

        List<UUID> activeMentorIds = mentorStudentLinkRepository
                .findMentorIdsByStudentIdAndStatus(student.getId(), MentorStudentLink.STATUS_ACTIVE);
        if (activeMentorIds.isEmpty()) {
            return List.of();
        }

        List<Track> tracks = trackRepository.findPublishedByMentorIdsWithMentor(activeMentorIds);
        if (tracks.isEmpty()) {
            return List.of();
        }

        List<UUID> trackIds = tracks.stream().map(Track::getId).toList();

        Set<UUID> enrolledTrackIds = new HashSet<>();
        for (StudentTrackEnrollment enrollment : enrollmentRepository.findByStudentIdAndTrackIdIn(student.getId(), trackIds)) {
            if (StudentTrackEnrollment.STATUS_ACTIVE.equalsIgnoreCase(enrollment.getStatus())) {
                enrolledTrackIds.add(enrollment.getTrack().getId());
            }
        }

        Map<UUID, List<StudentTrackDiscoveryDTO.SkillSummary>> skillsByTrack = new HashMap<>();
        for (Skill skill : skillRepository.findByTrackIdInAndActiveTrueOrderBySortOrderAsc(trackIds)) {
            skillsByTrack
                    .computeIfAbsent(skill.getTrack().getId(), k -> new ArrayList<>())
                    .add(new StudentTrackDiscoveryDTO.SkillSummary(
                            skill.getId(),
                            skill.getName(),
                            skill.getSlug(),
                            skill.getDifficultyLevel(),
                            skill.getSortOrder()
                    ));
        }

        List<StudentTrackDiscoveryDTO> response = new ArrayList<>(tracks.size());
        Set<UUID> seenTrackIds = new HashSet<>();
        for (Track track : tracks) {
            if (!seenTrackIds.add(track.getId())) {
                continue;
            }
            String enrollmentStatus = enrolledTrackIds.contains(track.getId()) ? ENROLLED : NOT_ENROLLED;
            response.add(new StudentTrackDiscoveryDTO(
                    track.getId(),
                    track.getName(),
                    track.getSlug(),
                    track.getDescription(),
                    track.getMentor().getId(),
                    track.getMentor().getUser().getFullName(),
                    enrollmentStatus,
                    skillsByTrack.getOrDefault(track.getId(), List.of())
            ));
        }

        return response;
    }

    @Transactional
    public EnrollmentResult enrollInTrack(UUID trackId, Authentication authentication) {
        User student = getAuthenticatedStudent(authentication);

        Track track = trackRepository.findById(trackId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Track not found: " + trackId));

        if (!track.isActive() || !Track.STATUS_PUBLISHED.equalsIgnoreCase(track.getStatus())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Track is not published");
        }

        if (track.getMentor() != null) {
            boolean linked = mentorStudentLinkRepository
                    .findByMentorIdAndStudentId(track.getMentor().getId(), student.getId())
                    .map(link -> MentorStudentLink.STATUS_ACTIVE.equalsIgnoreCase(link.getStatus()))
                    .orElse(false);

            if (!linked) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN,
                        "You must be actively connected to this mentor to enroll in their track"
                );
            }
        }

        Optional<StudentTrackEnrollment> existing =
                enrollmentRepository.findByStudentIdAndTrackId(student.getId(), trackId);
        if (existing.isPresent()) {
            if (StudentTrackEnrollment.STATUS_ACTIVE.equalsIgnoreCase(existing.get().getStatus())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "You are already enrolled in this track");
            }
            existing.get().setStatus(StudentTrackEnrollment.STATUS_ACTIVE);
            StudentTrackEnrollment reactivated = enrollmentRepository.save(existing.get());
            return new EnrollmentResult(toEnrollmentResponse(reactivated, track, student), false);
        }

        StudentTrackEnrollment enrollment = new StudentTrackEnrollment();
        enrollment.setStudent(student);
        enrollment.setTrack(track);
        enrollment.setStatus(StudentTrackEnrollment.STATUS_ACTIVE);

        StudentTrackEnrollment saved = enrollmentRepository.save(enrollment);
        return new EnrollmentResult(toEnrollmentResponse(saved, track, student), true);
    }

    private User getAuthenticatedStudent(Authentication authentication) {
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authenticated user not found"));
    }

    private StudentTrackEnrollmentResponse toEnrollmentResponse(StudentTrackEnrollment e, Track track, User student) {
        return new StudentTrackEnrollmentResponse(
                e.getId(),
                student.getId(),
                track.getId(),
                track.getSlug(),
                track.getName(),
                e.getStatus(),
                e.getEnrolledAt()
        );
    }
}
