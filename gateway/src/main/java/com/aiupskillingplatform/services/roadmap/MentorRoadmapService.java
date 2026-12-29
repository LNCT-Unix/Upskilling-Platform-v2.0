package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.roadmap.*;
import com.aiupskillingplatform.entities.MentorStudentLink;
import com.aiupskillingplatform.entities.StudentTrackEnrollment;
import com.aiupskillingplatform.entities.Track;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.entities.UserSkillMastery;
import com.aiupskillingplatform.repositories.MentorStudentLinkRepository;
import com.aiupskillingplatform.repositories.StudentTrackEnrollmentRepository;
import com.aiupskillingplatform.repositories.TrackRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.repositories.UserSkillMasteryRepository;
import com.aiupskillingplatform.services.dag.SkillGraphCacheService;
import jakarta.persistence.EntityNotFoundException;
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
@Transactional(readOnly = true)
public class MentorRoadmapService {

    private final TrackRepository trackRepository;
    private final UserRepository userRepository;
    private final MentorStudentLinkRepository mentorStudentLinkRepository;
    private final StudentTrackEnrollmentRepository enrollmentRepository;
    private final UserSkillMasteryRepository masteryRepository;
    private final MentorRoadmapCacheService mentorRoadmapCacheService;

    public MentorRoadmapResponseDTO getMentorRoadmap(UUID trackId, Authentication authentication) {
        Track track = trackRepository.findById(trackId)
                .orElseThrow(() -> new EntityNotFoundException("Track not found: " + trackId));
        return buildAuthorizedRoadmap(track, authentication);
    }

    public MentorRoadmapResponseDTO getMentorRoadmap(Track track, Authentication authentication) {
        return buildAuthorizedRoadmap(track, authentication);
    }

    public RoadmapStructureResponseDTO toLegacyStructure(MentorRoadmapResponseDTO roadmap) {
        List<CategoryDTO> categories = new ArrayList<>(roadmap.categories().size());
        int catIdx = 1;
        int stepIdx = 1;

        for (MentorRoadmapCategoryDTO category : roadmap.categories()) {
            List<StepDTO> steps = new ArrayList<>(category.skills().size());
            for (MentorRoadmapSkillDTO skill : category.skills()) {
                List<String> points = new ArrayList<>();
                if (skill.description() != null && !skill.description().isBlank()) {
                    points.add(skill.description());
                }
                if (skill.difficultyLevel() != null && !skill.difficultyLevel().isBlank()) {
                    points.add("Difficulty: " + skill.difficultyLevel());
                }
                if (!skill.prerequisites().isEmpty()) {
                    String prereqNames = skill.prerequisites().stream()
                            .map(MentorRoadmapPrerequisiteDTO::name)
                            .reduce((a, b) -> a + ", " + b)
                            .orElse("");
                    points.add("Prerequisites: " + prereqNames);
                }

                TopicDTO topic = new TopicDTO(skill.slug(), skill.name(), points);
                steps.add(new StepDTO(stepIdx++, skill.name(), skill.skillId(), skill.slug(), List.of(topic)));
            }
            categories.add(new CategoryDTO(catIdx++, category.categoryName(), steps));
        }

        return new RoadmapStructureResponseDTO(categories);
    }

    private MentorRoadmapResponseDTO buildAuthorizedRoadmap(Track track, Authentication authentication) {
        if (track.getMentor() == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "This endpoint is only for mentor-created tracks. Use GET /api/roadmap?track=" + track.getSlug()
            );
        }

        User user = resolveAuthenticatedUser(authentication);
        enforceMentorTrackAccess(track, user);

        MentorRoadmapResponseDTO cached = mentorRoadmapCacheService.getStaticMentorRoadmap(track.getId());

        Map<UUID, UserSkillMastery> masteryBySkillId = new HashMap<>();
        for (UserSkillMastery mastery : masteryRepository.findByUserIdAndTrackId(user.getId(), track.getId())) {
            if (mastery.getSkill() != null) {
                masteryBySkillId.put(mastery.getSkill().getId(), mastery);
            }
        }

        Map<UUID, List<UUID>> prereqsBySkill = new HashMap<>();
        for (MentorRoadmapCategoryDTO category : cached.categories()) {
            for (MentorRoadmapSkillDTO skill : category.skills()) {
                List<UUID> prereqIds = skill.prerequisites().stream()
                        .map(MentorRoadmapPrerequisiteDTO::skillId)
                        .toList();
                prereqsBySkill.put(skill.skillId(), prereqIds);
            }
        }

        List<MentorRoadmapCategoryDTO> categoriesWithProgress = new ArrayList<>(cached.categories().size());
        for (MentorRoadmapCategoryDTO category : cached.categories()) {
            List<MentorRoadmapSkillDTO> skillsWithProgress = new ArrayList<>(category.skills().size());
            for (MentorRoadmapSkillDTO skill : category.skills()) {
                UserSkillMastery mastery = masteryBySkillId.get(skill.skillId());
                String status = SkillGraphCacheService.resolveEffectiveStatus(
                        skill.skillId(), masteryBySkillId, prereqsBySkill
                );
                Double masteryScore = mastery != null && mastery.getMasteryScore() != null ? mastery.getMasteryScore() : 0.0;

                skillsWithProgress.add(new MentorRoadmapSkillDTO(
                        skill.skillId(),
                        skill.name(),
                        skill.slug(),
                        skill.description(),
                        skill.difficultyLevel(),
                        skill.sortOrder(),
                        skill.prerequisites(),
                        skill.resources(),
                        status,
                        masteryScore
                ));
            }
            categoriesWithProgress.add(new MentorRoadmapCategoryDTO(
                    category.categoryId(),
                    category.categoryName(),
                    category.categorySlug(),
                    category.sortOrder(),
                    skillsWithProgress
            ));
        }

        return new MentorRoadmapResponseDTO(
                cached.trackId(),
                cached.trackName(),
                cached.trackSlug(),
                cached.description(),
                cached.mentorId(),
                cached.status(),
                categoriesWithProgress
        );
    }

    private User resolveAuthenticatedUser(Authentication authentication) {
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
    }

    private void enforceMentorTrackAccess(Track track, User user) {
        boolean isOwner = track.getMentor().getUser() != null
                && track.getMentor().getUser().getId().equals(user.getId());
        if (isOwner) {
            return;
        }

        if (!track.isActive() || !Track.STATUS_PUBLISHED.equalsIgnoreCase(track.getStatus())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Track is not published");
        }

        boolean linked = mentorStudentLinkRepository
                .findByMentorIdAndStudentId(track.getMentor().getId(), user.getId())
                .map(link -> MentorStudentLink.STATUS_ACTIVE.equalsIgnoreCase(link.getStatus()))
                .orElse(false);

        if (!linked) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You must be actively connected to this mentor to access this roadmap"
            );
        }

        boolean enrolled = enrollmentRepository
                .findByStudentIdAndTrackId(user.getId(), track.getId())
                .map(e -> StudentTrackEnrollment.STATUS_ACTIVE.equalsIgnoreCase(e.getStatus()))
                .orElse(false);

        if (!enrolled) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You must be actively enrolled in this track to access this roadmap"
            );
        }
    }
}
