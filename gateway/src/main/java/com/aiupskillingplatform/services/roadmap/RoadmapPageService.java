package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.roadmap.*;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.repositories.*;
import com.aiupskillingplatform.services.mentor.LearningActivityService;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class RoadmapPageService {

    private final RoadmapTopicRepository topicRepository;
    private final RoadmapResourceRepository resourceRepository;
    private final RoadmapUserProgressRepository userProgressRepository;
    private final TrackRepository trackRepository;
    private final UserSkillMasteryRepository masteryRepository;
    private final CodingQuestionRepository codingQuestionRepository;
    private final RoadmapStructureCacheService roadmapStructureCacheService;
    private final MentorRoadmapService mentorRoadmapService;
    private final MentorStudentLinkRepository mentorStudentLinkRepository;
    private final StudentTrackEnrollmentRepository enrollmentRepository;
    private final UserRepository userRepository;
    private final LearningActivityService learningActivityService;

    public RoadmapStructureResponseDTO getRoadmapStructure(String trackName) {
        return roadmapStructureCacheService.getRoadmapStructure(trackName);
    }

    @Transactional(readOnly = true)
    public RoadmapStructureResponseDTO getRoadmapStructure(String trackName, Authentication authentication) {
        if (trackName == null || trackName.isBlank()) {
            throw new EntityNotFoundException("Track not found: " + trackName);
        }
        String trimmed = trackName.trim();
        Optional<Track> trackOpt = trackRepository.findBySlug(trimmed);
        if (trackOpt.isPresent() && trackOpt.get().getMentor() != null) {
            MentorRoadmapResponseDTO mentorRoadmap =
                    mentorRoadmapService.getMentorRoadmap(trackOpt.get(), authentication);
            return mentorRoadmapService.toLegacyStructure(mentorRoadmap);
        }
        return roadmapStructureCacheService.getRoadmapStructure(trimmed);
    }

    @Transactional(readOnly = true)
    public MentorRoadmapResponseDTO getMentorRoadmap(UUID trackId, Authentication authentication) {
        return mentorRoadmapService.getMentorRoadmap(trackId, authentication);
    }

    @Transactional(readOnly = true)
    public UserProgressResponseDTO getUserProgress(UUID userId, String trackName) {
        Track track = resolveTrackForUser(trackName, userId);
        return buildProgressResponse(userId, track.getId());
    }

    @Transactional
    public UserProgressResponseDTO updateProgress(User user, String trackName, String topicKey, boolean done) {
        Track track = resolveTrackForUser(trackName, user.getId());
        if (!topicRepository.existsByIdAndStepCategoryTrackId(topicKey, track.getId())) {
            throw new EntityNotFoundException("Topic not found in track " + track.getSlug() + ": " + topicKey);
        }

        if (done) {
            Optional<RoadmapUserProgress> existing = userProgressRepository.findByUserIdAndTopicKey(user.getId(), topicKey);
            if (existing.isEmpty()) {
                RoadmapUserProgress progress = new RoadmapUserProgress();
                progress.setUser(user);
                progress.setTopicKey(topicKey);
                progress.setCompletedAt(Instant.now());
                userProgressRepository.save(progress);
            }
            learningActivityService.recordActivity(
                    user.getId(),
                    track.getId(),
                    null,
                    "ROADMAP_PROGRESS_UPDATE",
                    topicKey
            );
        } else {
            userProgressRepository.deleteByUserIdAndTopicKey(user.getId(), topicKey);
        }

        return buildProgressResponse(user.getId(), track.getId());
    }

    private UserProgressResponseDTO buildProgressResponse(UUID userId, UUID trackId) {
        List<String> completed = userProgressRepository.findCompletedTopicKeysByUserIdAndTrackId(userId, trackId);
        Map<UUID, String> skillStatuses = new LinkedHashMap<>();
        for (UserSkillMastery mastery : masteryRepository.findByUserIdAndTrackId(userId, trackId)) {
            if (mastery.getSkill() != null) {
                skillStatuses.put(
                        mastery.getSkill().getId(),
                        mastery.getStatus() != null ? mastery.getStatus() : "LOCKED"
                );
            }
        }
        return new UserProgressResponseDTO(completed, skillStatuses);
    }

    @Transactional(readOnly = true)
    public List<TopicResourceResponseDTO> getTopicResources(String topicKey, String type, String trackName) {
        return getTopicResources(topicKey, type, trackName, null);
    }

    @Transactional(readOnly = true)
    public List<TopicResourceResponseDTO> getTopicResources(
            String topicKey,
            String type,
            String trackName,
            Authentication authentication
    ) {
        if (trackName != null && !trackName.isBlank()) {
            Track track = resolveTrackForLearningContent(trackName, authentication);

            if (!topicRepository.existsByIdAndStepCategoryTrackId(topicKey, track.getId())) {
                throw new EntityNotFoundException("Topic not found in track " + track.getSlug() + ": " + topicKey);
            }
        } else if (!topicRepository.existsById(topicKey)) {
            throw new EntityNotFoundException("Topic not found: " + topicKey);
        }

        List<RoadmapResource> resources = (type == null || type.isBlank() || "all".equalsIgnoreCase(type.trim()))
                ? resourceRepository.findByTopicId(topicKey)
                : resourceRepository.findByTopicIdAndTypeIgnoreCase(topicKey, type.trim());

        List<TopicResourceResponseDTO> dtos = new ArrayList<>(resources.size());
        for (RoadmapResource res : resources) {
            dtos.add(new TopicResourceResponseDTO(res.getTitle(), res.getUrl()));
        }
        return dtos;
    }

    @Transactional(readOnly = true)
    public List<TopicQuestionResponseDTO> getTopicQuestions(String trackName) {
        return getTopicQuestions(trackName, null);
    }

    @Transactional(readOnly = true)
    public List<TopicQuestionResponseDTO> getTopicQuestions(String trackName, Authentication authentication) {
        List<RoadmapTopic> topics;
        if (trackName != null && !trackName.isBlank()) {
            Track track = resolveTrackForLearningContent(trackName, authentication);
            topics = topicRepository.findByTrackIdOrderByOrderAsc(track.getId());
        } else {
            topics = topicRepository.findAllByOrderByOrderAsc();
        }

        if (topics.isEmpty()) {
            return Collections.emptyList();
        }

        List<String> topicIds = topics.stream().map(RoadmapTopic::getId).toList();
        List<TopicQuestionResponseDTO> allMatches = codingQuestionRepository.findTopicQuestionsByTopicIdIn(topicIds);

        Map<String, TopicQuestionResponseDTO> firstByTopic = new HashMap<>();
        for (TopicQuestionResponseDTO dto : allMatches) {
            firstByTopic.putIfAbsent(dto.topicId(), dto);
        }

        List<TopicQuestionResponseDTO> result = new ArrayList<>(firstByTopic.size());
        for (RoadmapTopic topic : topics) {
            TopicQuestionResponseDTO dto = firstByTopic.get(topic.getId());
            if (dto != null) {
                result.add(dto);
            }
        }
        return result;
    }

    private Track resolveTrackForLearningContent(String trackName, Authentication authentication) {
        Track track = trackRepository.findBySlug(trackName.trim())
                .orElseThrow(() -> new EntityNotFoundException("Track not found: " + trackName));

        if (track.getMentor() == null) {
            if (!track.isActive()) {
                throw new EntityNotFoundException("Track not found: " + trackName);
            }
            return track;
        }

        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        User user = userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));

        enforceMentorTrackEnrollment(track, user.getId());
        return track;
    }

    private Track resolveTrackForUser(String trackName, UUID userId) {
        Track track = trackRepository.findBySlug(trackName.trim())
                .orElseThrow(() -> new EntityNotFoundException("Track not found: " + trackName));

        if (track.getMentor() == null) {
            if (!track.isActive()) {
                throw new EntityNotFoundException("Track not found: " + trackName);
            }
            return track;
        }

        enforceMentorTrackEnrollment(track, userId);
        return track;
    }

    private void enforceMentorTrackEnrollment(Track track, UUID userId) {
        boolean isOwner = track.getMentor().getUser() != null
                && track.getMentor().getUser().getId().equals(userId);
        if (isOwner) {
            return;
        }

        if (!track.isActive() || !Track.STATUS_PUBLISHED.equalsIgnoreCase(track.getStatus())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Track is not published");
        }

        boolean linked = mentorStudentLinkRepository
                .findByMentorIdAndStudentId(track.getMentor().getId(), userId)
                .map(link -> MentorStudentLink.STATUS_ACTIVE.equalsIgnoreCase(link.getStatus()))
                .orElse(false);
        if (!linked) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You must be actively connected to this mentor to access this track"
            );
        }

        boolean enrolled = enrollmentRepository
                .findByStudentIdAndTrackId(userId, track.getId())
                .map(e -> StudentTrackEnrollment.STATUS_ACTIVE.equalsIgnoreCase(e.getStatus()))
                .orElse(false);
        if (!enrolled) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You must be actively enrolled in this track to access its learning content"
            );
        }
    }

    private Track resolveSkill(String trackName) {
        return trackRepository.findBySlugAndActiveTrue(trackName.trim())
                .orElseThrow(() -> new EntityNotFoundException("Track not found: " + trackName));
    }

}
