package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.dto.dag.SkillDependencyResponseDTO;
import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.repositories.*;
import com.aiupskillingplatform.services.dag.SkillGraphService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class TrackService {

    private final TrackRepository trackRepository;
    private final SkillRepository skillRepository;
    private final SkillCategoryRepository skillCategoryRepository;
    private final SkillDependencyRepository dependencyRepository;
    private final MentorAiService mentorAiService;
    private final SkillGraphService skillGraphService;

    @Transactional(readOnly = true)
    public List<TrackResponse> getMentorTracks(Authentication authentication) {
        MentorProfile mentor = mentorAiService.getRequiredMentorProfile(authentication);
        return trackRepository.findByMentorIdOrderByNameAsc(mentor.getId())
                .stream()
                .map(this::toTrackResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<SkillResponse> getTrackSkills(UUID trackId, Authentication authentication) {
        MentorProfile mentor = mentorAiService.getRequiredMentorProfile(authentication);
        mentorAiService.getOwnedTrack(trackId, mentor);
        return skillRepository.findByTrackIdAndActiveTrueOrderBySortOrderAsc(trackId)
                .stream()
                .map(this::toSkillResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<SkillCategoryResponse> getCategories() {
        return skillCategoryRepository.findByActiveTrueOrderBySortOrderAsc()
                .stream()
                .map(c -> new SkillCategoryResponse(c.getId(), c.getName(), c.getSlug()))
                .toList();
    }

    @Transactional
    public TrackResponse createTrack(CreateTrackRequest request, Authentication authentication) {
        MentorProfile mentor = mentorAiService.getRequiredMentorProfile(authentication);
        String normalizedSlug = mentorAiService.normalizeSlug(request.slug());

        if (trackRepository.existsBySlug(normalizedSlug)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Track with slug '" + normalizedSlug + "' already exists"
            );
        }

        Track track = new Track();
        track.setName(request.name().trim());
        track.setSlug(normalizedSlug);
        track.setDescription(request.description());
        track.setMentor(mentor);
        track.setStatus(Track.STATUS_DRAFT);
        track.setActive(false);
        track.setValidated(false);
        track.setLastValidatedAt(null);

        return toTrackResponse(trackRepository.save(track));
    }

    @Transactional
    public SkillResponse addSkill(UUID trackId, CreateSkillRequest request, Authentication authentication) {
        Track track = mentorAiService.getOwnedTrack(trackId, mentorAiService.getRequiredMentorProfile(authentication));
        Skill skill = new Skill();
        skill.setTrack(track);
        skill.setActive(true);
        applySkillFields(trackId, skill, request, null);

        Skill saved = skillRepository.save(skill);
        markInvalidated(track);
        return toSkillResponse(saved);
    }

    @Transactional
    public SkillResponse updateSkill(UUID trackId, UUID skillId, CreateSkillRequest request, Authentication authentication) {
        Track track = mentorAiService.getOwnedTrack(trackId, mentorAiService.getRequiredMentorProfile(authentication));
        Skill skill = getOwnedTrackSkill(trackId, skillId);
        applySkillFields(trackId, skill, request, skillId);

        Skill saved = skillRepository.save(skill);
        markInvalidated(track);
        return toSkillResponse(saved);
    }

    @Transactional
    public List<SkillDependencyResponseDTO> addPrerequisites(
            UUID trackId,
            UUID skillId,
            AddPrerequisitesRequest request,
            Authentication authentication
    ) {
        MentorProfile mentor = mentorAiService.getRequiredMentorProfile(authentication);
        Track track = mentorAiService.getOwnedTrack(trackId, mentor);
        Skill dependent = getOwnedTrackSkill(trackId, skillId);

        List<UUID> uniquePrereqIds = new ArrayList<>(new LinkedHashSet<>(request.prerequisiteSkillIds()));
        List<SkillDependencyResponseDTO> created = new ArrayList<>(uniquePrereqIds.size());

        for (UUID prereqId : uniquePrereqIds) {
            if (prereqId == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Prerequisite skill ID cannot be null");
            }
            if (prereqId.equals(skillId)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A skill cannot depend on itself");
            }

            Skill prereq = getOwnedTrackSkill(trackId, prereqId);

            if (dependencyRepository.existsByPrerequisiteSkillIdAndDependentSkillId(prereqId, skillId)) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "Prerequisite dependency already exists: " + prereq.getName() + " -> " + dependent.getName()
                );
            }

            if (skillGraphService.hasPath(trackId, skillId, prereqId)) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Adding prerequisite '" + prereq.getName() + "' creates a circular dependency"
                );
            }

            SkillDependency dependency = new SkillDependency();
            dependency.setPrerequisiteSkill(prereq);
            dependency.setDependentSkill(dependent);
            dependency.setCreatedBy(mentor.getUser());

            SkillDependency saved = dependencyRepository.saveAndFlush(dependency);
            created.add(new SkillDependencyResponseDTO(
                    saved.getId(),
                    prereq.getId(),
                    prereq.getName(),
                    dependent.getId(),
                    dependent.getName()
            ));
        }

        markInvalidated(track);
        return created;
    }

    @Transactional
    public void removeSkill(UUID trackId, UUID skillId, Authentication authentication) {
        Track track = mentorAiService.getOwnedTrack(trackId, mentorAiService.getRequiredMentorProfile(authentication));
        Skill skill = getOwnedTrackSkill(trackId, skillId);

        List<SkillDependency> prereqLinks = dependencyRepository.findByPrerequisiteSkillId(skillId);
        List<SkillDependency> dependentLinks = dependencyRepository.findByDependentSkillId(skillId);
        if (!prereqLinks.isEmpty()) {
            dependencyRepository.deleteAll(prereqLinks);
        }
        if (!dependentLinks.isEmpty()) {
            dependencyRepository.deleteAll(dependentLinks);
        }

        skill.setActive(false);
        skillRepository.save(skill);
        markInvalidated(track);
    }

    @Transactional
    public TrackPublishResponse publishTrack(UUID trackId, Authentication authentication) {
        Track track = mentorAiService.getOwnedTrack(trackId, mentorAiService.getRequiredMentorProfile(authentication));
        List<String> errors = validateTrackDag(trackId);
        if (!errors.isEmpty()) {
            track.setValidated(false);
            track.setLastValidatedAt(null);
            trackRepository.save(track);
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Track validation failed: " + String.join("; ", errors)
            );
        }

        Instant now = Instant.now();
        track.setValidated(true);
        track.setLastValidatedAt(now);
        track.setStatus(Track.STATUS_PUBLISHED);
        track.setActive(true);
        Track saved = trackRepository.save(track);
        mentorAiService.evictTrackCaches(saved);

        return new TrackPublishResponse(
                saved.getId(),
                saved.getSlug(),
                saved.getStatus(),
                saved.isActive(),
                saved.getLastValidatedAt()
        );
    }

    private List<String> validateTrackDag(UUID trackId) {
        List<Skill> skills = skillRepository.findByTrackIdAndActiveTrueOrderBySortOrderAsc(trackId);
        List<SkillDependency> dependencies = dependencyRepository.findByTrackId(trackId);

        List<String> errors = new ArrayList<>();
        if (skills.isEmpty()) {
            errors.add("Track must contain at least one active skill before publishing");
            return errors;
        }

        Map<UUID, Skill> skillMap = new HashMap<>();
        Set<String> seenNames = new HashSet<>();
        Set<String> seenSlugs = new HashSet<>();

        for (Skill skill : skills) {
            skillMap.put(skill.getId(), skill);
            if (!seenNames.add(skill.getName().trim().toLowerCase(Locale.ROOT))) {
                errors.add("Duplicate skill name: " + skill.getName());
            }
            if (!seenSlugs.add(skill.getSlug().trim().toLowerCase(Locale.ROOT))) {
                errors.add("Duplicate skill slug: " + skill.getSlug());
            }
        }

        Map<UUID, Integer> inDegree = new HashMap<>();
        Map<UUID, List<UUID>> adjacency = new HashMap<>();
        for (UUID id : skillMap.keySet()) {
            inDegree.put(id, 0);
            adjacency.put(id, new ArrayList<>());
        }

        Set<String> seenEdges = new HashSet<>();
        for (SkillDependency dep : dependencies) {
            UUID prereqId = dep.getPrerequisiteSkill().getId();
            UUID dependentId = dep.getDependentSkill().getId();
            if (!skillMap.containsKey(prereqId) || !skillMap.containsKey(dependentId)) {
                continue;
            }
            if (prereqId.equals(dependentId)) {
                errors.add("Self-dependency detected on skill: " + skillMap.get(prereqId).getName());
                continue;
            }
            if (!seenEdges.add(prereqId + "->" + dependentId)) {
                errors.add("Duplicate dependency detected: " + prereqId + "->" + dependentId);
                continue;
            }
            adjacency.get(prereqId).add(dependentId);
            inDegree.put(dependentId, inDegree.get(dependentId) + 1);
        }

        Queue<UUID> queue = new ArrayDeque<>();
        for (Map.Entry<UUID, Integer> entry : inDegree.entrySet()) {
            if (entry.getValue() == 0) {
                queue.add(entry.getKey());
            }
        }

        int visited = 0;
        while (!queue.isEmpty()) {
            UUID current = queue.poll();
            visited++;
            for (UUID nextId : adjacency.get(current)) {
                int updated = inDegree.get(nextId) - 1;
                inDegree.put(nextId, updated);
                if (updated == 0) {
                    queue.add(nextId);
                }
            }
        }

        if (visited != skills.size()) {
            errors.add("Circular dependency detected in track skill graph");
        }
        return errors;
    }

    private void applySkillFields(UUID trackId, Skill skill, CreateSkillRequest request, UUID excludeSkillId) {
        String normalizedSlug = mentorAiService.normalizeSlug(request.slug());
        String normalizedName = request.name().trim();
        String difficulty = mentorAiService.normalizeDifficulty(request.difficultyLevel());

        boolean slugChanged = excludeSkillId == null || !skill.getSlug().equalsIgnoreCase(normalizedSlug);
        if (slugChanged && skillRepository.existsBySlug(normalizedSlug)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Skill with slug '" + normalizedSlug + "' already exists");
        }

        ensureNoDuplicateSkillName(trackId, normalizedName, excludeSkillId);

        SkillCategory category = skillCategoryRepository.findByIdAndActiveTrue(request.categoryId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Skill category not found: " + request.categoryId()));

        skill.setCategory(category);
        skill.setName(normalizedName);
        skill.setSlug(normalizedSlug);
        skill.setDescription(request.description());
        skill.setDifficultyLevel(difficulty);
        skill.setSortOrder(request.sortOrder());
    }

    private void ensureNoDuplicateSkillName(UUID trackId, String skillName, UUID excludeSkillId) {
        String normalized = skillName.trim().toLowerCase(Locale.ROOT);
        boolean duplicate = skillRepository.findByTrackIdAndActiveTrue(trackId).stream()
                .filter(s -> excludeSkillId == null || !s.getId().equals(excludeSkillId))
                .anyMatch(s -> s.getName().trim().toLowerCase(Locale.ROOT).equals(normalized));

        if (duplicate) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Skill with name '" + skillName + "' already exists in this track"
            );
        }
    }

    private void markInvalidated(Track track) {
        track.setValidated(false);
        track.setLastValidatedAt(null);
        trackRepository.save(track);
        mentorAiService.evictTrackCaches(track);
    }

    private Skill getOwnedTrackSkill(UUID trackId, UUID skillId) {
        Skill skill = skillRepository.findByIdAndActiveTrue(skillId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Skill not found or inactive: " + skillId));

        if (!skill.getTrack().getId().equals(trackId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Skill does not belong to this track: " + skillId);
        }
        return skill;
    }

    private TrackResponse toTrackResponse(Track track) {
        return new TrackResponse(
                track.getId(),
                track.getName(),
                track.getSlug(),
                track.getDescription(),
                track.isActive(),
                track.getMentor() != null ? track.getMentor().getId() : null,
                track.getStatus(),
                track.isValidated(),
                track.getLastValidatedAt()
        );
    }

    private SkillResponse toSkillResponse(Skill skill) {
        return new SkillResponse(
                skill.getId(),
                skill.getTrack().getId(),
                skill.getCategory().getId(),
                skill.getCategory().getName(),
                skill.getName(),
                skill.getSlug(),
                skill.getDescription(),
                skill.getDifficultyLevel(),
                skill.getSortOrder(),
                skill.isActive()
        );
    }
}
