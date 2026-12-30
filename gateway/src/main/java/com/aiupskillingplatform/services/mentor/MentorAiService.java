package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.repositories.*;
import com.aiupskillingplatform.services.dag.SkillGraphCacheService;
import com.aiupskillingplatform.services.roadmap.MentorRoadmapCacheService;
import com.aiupskillingplatform.services.roadmap.RoadmapStructureCacheService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class MentorAiService {

    private static final Set<String> VALID_DIFFICULTIES = Set.of("BEGINNER", "INTERMEDIATE", "ADVANCED");

    private final MentorAiJobRepository mentorAiJobRepository;
    private final TrackRepository trackRepository;
    private final SkillRepository skillRepository;
    private final SkillCategoryRepository skillCategoryRepository;
    private final SkillDependencyRepository dependencyRepository;
    private final MentorProfileRepository mentorProfileRepository;
    private final UserRepository userRepository;
    private final MentorAiKafkaProducer kafkaProducer;
    private final SkillGraphCacheService skillGraphCacheService;
    private final MentorRoadmapCacheService mentorRoadmapCacheService;
    private final RoadmapStructureCacheService roadmapStructureCacheService;
    private final ObjectMapper objectMapper;

    @Transactional
    public MentorAiJobResponse requestSkillGeneration(
            UUID trackId,
            GenerateTrackSuggestionsRequest request,
            Authentication authentication
    ) {
        MentorProfile mentor = getRequiredMentorProfile(authentication);
        Track track = getOwnedTrack(trackId, mentor);

        List<Map<String, Object>> existingSkills = skillRepository
                .findByTrackIdAndActiveTrueOrderBySortOrderAsc(trackId)
                .stream()
                .map(s -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("name", s.getName());
                    m.put("slug", s.getSlug());
                    m.put("difficultyLevel", s.getDifficultyLevel());
                    return m;
                })
                .toList();

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("jobType", MentorAiJob.TYPE_SKILLS);
        payload.put("mentorId", mentor.getId().toString());
        payload.put("trackId", track.getId().toString());
        payload.put("trackName", track.getName());
        payload.put("trackDescription", track.getDescription() != null ? track.getDescription() : "");
        payload.put("prompt", request != null && request.prompt() != null ? request.prompt() : "");
        payload.put("targetLevel", request != null && request.targetLevel() != null ? request.targetLevel() : "BEGINNER");
        payload.put("skillCount", request != null && request.skillCount() != null ? request.skillCount() : 6);
        payload.put("existingSkills", existingSkills);

        return createAndPublishJob(MentorAiJob.TYPE_SKILLS, track, null, mentor, payload);
    }

    @Transactional
    public MentorAiJobResponse createAndPublishJob(
            String jobType,
            Track track,
            Skill skill,
            MentorProfile mentor,
            Map<String, Object> payload
    ) {
        MentorAiJob job = new MentorAiJob();
        job.setJobType(jobType);
        job.setTrack(track);
        job.setSkill(skill);
        job.setMentor(mentor);
        job.setStatus(MentorAiJob.STATUS_QUEUED);
        job.setRequestPayload(serializePayload(payload));
        MentorAiJob saved = mentorAiJobRepository.saveAndFlush(job);

        payload.put("jobId", saved.getId().toString());
        Runnable publish = () -> kafkaProducer.publishJob(saved.getId(), payload);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    publish.run();
                }
            });
        } else {
            publish.run();
        }
        return toJobResponse(saved);
    }

    @Transactional(readOnly = true)
    public MentorAiJobResponse getDraft(UUID trackId, UUID jobId, Authentication authentication) {
        MentorProfile mentor = getRequiredMentorProfile(authentication);
        getOwnedTrack(trackId, mentor);

        if (jobId != null) {
            MentorAiJob job = mentorAiJobRepository.findById(jobId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "AI job not found: " + jobId));
            if (!job.getTrack().getId().equals(trackId)) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "AI job not found for this track");
            }
            if (!job.getMentor().getId().equals(mentor.getId())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to view this AI job");
            }
            return toJobResponse(job);
        }

        return toJobResponse(resolveSkillDraftJob(trackId, null, mentor));
    }

    @Transactional
    public MentorAiJobResponse updateDraft(
            UUID trackId,
            UUID jobId,
            UpdateAiSkillDraftRequest request,
            Authentication authentication
    ) {
        MentorProfile mentor = getRequiredMentorProfile(authentication);
        getOwnedTrack(trackId, mentor);
        MentorAiJob job = resolveSkillDraftJob(trackId, jobId, mentor);

        if (!MentorAiJob.STATUS_COMPLETED.equals(job.getStatus())) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Only COMPLETED drafts can be edited. Current job status: " + job.getStatus()
            );
        }

        List<Map<String, Object>> normalizedSkills = new ArrayList<>(request.skills().size());
        for (UpdateAiSkillDraftRequest.DraftSkillItem item : request.skills()) {
            String difficulty = normalizeDifficulty(item.difficultyLevel());
            Map<String, Object> skillMap = new LinkedHashMap<>();
            skillMap.put("name", item.name().trim());
            skillMap.put("slug", normalizeSlug(item.slug()));
            skillMap.put("categoryId", item.categoryId().toString());
            skillMap.put("description", item.description() != null ? item.description().trim() : "");
            skillMap.put("difficultyLevel", difficulty);
            skillMap.put("sortOrder", item.sortOrder());
            skillMap.put("prerequisiteSlugs", item.prerequisiteSlugs() != null
                    ? item.prerequisiteSlugs().stream().map(this::normalizeSlug).toList()
                    : List.of());
            normalizedSkills.add(skillMap);
        }

        Map<String, Object> updatedPayload = new LinkedHashMap<>();
        updatedPayload.put("editable", true);
        updatedPayload.put("autoPublished", false);
        updatedPayload.put("skills", normalizedSkills);

        job.setDraftPayload(serializePayload(updatedPayload));
        return toJobResponse(mentorAiJobRepository.save(job));
    }

    @Transactional
    public ApproveAiSkillDraftResponse approveDraft(
            UUID trackId,
            UUID jobId,
            UUID defaultCategoryId,
            Authentication authentication
    ) {
        MentorProfile mentor = getRequiredMentorProfile(authentication);
        Track track = getOwnedTrack(trackId, mentor);
        MentorAiJob job = resolveSkillDraftJob(trackId, jobId, mentor);

        if (!MentorAiJob.STATUS_COMPLETED.equals(job.getStatus())) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Only COMPLETED drafts can be approved. Current job status: " + job.getStatus()
            );
        }

        int transitioned = mentorAiJobRepository.transitionFromCompleted(
                job.getId(),
                MentorAiJob.STATUS_APPROVED,
                Instant.now()
        );
        if (transitioned == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Draft has already been finalized");
        }

        JsonNode root = parseJson(job.getDraftPayload());
        JsonNode skillsNode = root != null ? root.get("skills") : null;
        if (skillsNode == null || !skillsNode.isArray() || skillsNode.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Draft contains no skills to approve");
        }

        List<Skill> existingSkills = skillRepository.findByTrackIdAndActiveTrue(trackId);
        Set<String> existingNames = new HashSet<>();
        Map<String, Skill> skillBySlug = new HashMap<>();
        for (Skill existing : existingSkills) {
            existingNames.add(existing.getName().trim().toLowerCase(Locale.ROOT));
            skillBySlug.put(existing.getSlug().trim().toLowerCase(Locale.ROOT), existing);
        }

        List<Skill> createdSkills = new ArrayList<>();
        List<JsonNode> draftItems = new ArrayList<>();
        Set<String> draftSlugs = new HashSet<>();
        Set<String> draftNames = new HashSet<>();

        for (JsonNode node : skillsNode) {
            draftItems.add(node);
            String name = textOrNull(node.get("name"));
            String slug = textOrNull(node.get("slug"));
            if (name == null || slug == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Each draft skill requires name and slug");
            }
            String normSlug = normalizeSlug(slug);
            String normName = name.toLowerCase(Locale.ROOT);

            if (!draftSlugs.add(normSlug) || skillRepository.existsBySlug(normSlug)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Duplicate skill slug: " + normSlug);
            }
            if (!draftNames.add(normName) || existingNames.contains(normName)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Duplicate skill name in track: " + name);
            }

            UUID categoryId = parseOptionalUuid(textOrNull(node.get("categoryId")));
            if (categoryId == null) {
                categoryId = defaultCategoryId;
            }
            if (categoryId == null) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "categoryId is required for skill '" + name + "' (provide in draft item or defaultCategoryId)"
                );
            }
            UUID resolvedCategoryId = categoryId;
            SkillCategory category = skillCategoryRepository.findByIdAndActiveTrue(resolvedCategoryId)
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND,
                            "Skill category not found: " + resolvedCategoryId
                    ));

            String difficulty = normalizeDifficulty(
                    Optional.ofNullable(textOrNull(node.get("difficultyLevel"))).orElse("BEGINNER")
            );
            Integer sortOrder = node.hasNonNull("sortOrder") ? node.get("sortOrder").asInt() : null;

            Skill skill = new Skill();
            skill.setTrack(track);
            skill.setCategory(category);
            skill.setName(name);
            skill.setSlug(normSlug);
            skill.setDescription(textOrNull(node.get("description")));
            skill.setDifficultyLevel(difficulty);
            skill.setSortOrder(sortOrder);
            skill.setActive(true);

            Skill saved = skillRepository.save(skill);
            createdSkills.add(saved);
            skillBySlug.put(normSlug, saved);
        }

        List<SkillDependency> newDependencies = new ArrayList<>();
        Set<String> newEdgeKeys = new HashSet<>();

        for (JsonNode node : draftItems) {
            String dependentSlug = normalizeSlug(textOrNull(node.get("slug")));
            Skill dependent = skillBySlug.get(dependentSlug);
            JsonNode prereqNode = node.get("prerequisiteSlugs");
            if (prereqNode == null || !prereqNode.isArray()) {
                continue;
            }

            for (JsonNode p : prereqNode) {
                String prereqSlug = textOrNull(p);
                if (prereqSlug == null) continue;
                String normPrereqSlug = normalizeSlug(prereqSlug);

                if (normPrereqSlug.equals(dependentSlug)) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Self-dependency on skill: " + dependentSlug);
                }
                Skill prereq = skillBySlug.get(normPrereqSlug);
                if (prereq == null) {
                    throw new ResponseStatusException(
                            HttpStatus.BAD_REQUEST,
                            "Unknown prerequisite slug '" + normPrereqSlug + "' for skill '" + dependentSlug + "'"
                    );
                }
                String edgeKey = prereq.getId() + "->" + dependent.getId();
                if (!newEdgeKeys.add(edgeKey) ||
                        dependencyRepository.existsByPrerequisiteSkillIdAndDependentSkillId(prereq.getId(), dependent.getId())) {
                    throw new ResponseStatusException(
                            HttpStatus.CONFLICT,
                            "Duplicate prerequisite dependency: " + normPrereqSlug + " -> " + dependentSlug
                    );
                }

                SkillDependency dep = new SkillDependency();
                dep.setPrerequisiteSkill(prereq);
                dep.setDependentSkill(dependent);
                dep.setCreatedBy(mentor.getUser());
                newDependencies.add(dep);
            }
        }

        if (!newDependencies.isEmpty()) {
            dependencyRepository.saveAll(newDependencies);
        }

        ensureNoCyclesInTrack(trackId);

        track.setValidated(false);
        track.setLastValidatedAt(null);
        trackRepository.save(track);
        evictTrackCaches(track);

        List<SkillResponse> skillResponses = createdSkills.stream()
                .map(s -> new SkillResponse(
                        s.getId(),
                        track.getId(),
                        s.getCategory().getId(),
                        s.getCategory().getName(),
                        s.getName(),
                        s.getSlug(),
                        s.getDescription(),
                        s.getDifficultyLevel(),
                        s.getSortOrder(),
                        s.isActive()
                ))
                .toList();

        return new ApproveAiSkillDraftResponse(
                job.getId(),
                track.getId(),
                createdSkills.size(),
                newDependencies.size(),
                skillResponses
        );
    }

    @Transactional
    public void rejectDraft(UUID trackId, UUID jobId, Authentication authentication) {
        MentorProfile mentor = getRequiredMentorProfile(authentication);
        getOwnedTrack(trackId, mentor);
        MentorAiJob job = resolveSkillDraftJob(trackId, jobId, mentor);

        if (!MentorAiJob.STATUS_COMPLETED.equals(job.getStatus())) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Only COMPLETED drafts can be rejected. Current job status: " + job.getStatus()
            );
        }

        int transitioned = mentorAiJobRepository.transitionFromCompleted(
                job.getId(),
                MentorAiJob.STATUS_REJECTED,
                Instant.now()
        );
        if (transitioned == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Draft has already been finalized");
        }
    }

    private MentorAiJob resolveSkillDraftJob(UUID trackId, UUID jobId, MentorProfile mentor) {
        MentorAiJob job;
        if (jobId != null) {
            job = mentorAiJobRepository.findById(jobId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "AI draft job not found: " + jobId));
            if (!job.getTrack().getId().equals(trackId) || !MentorAiJob.TYPE_SKILLS.equals(job.getJobType())) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "AI skill draft not found for this track");
            }
            if (!job.getMentor().getId().equals(mentor.getId())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to access this AI draft");
            }
            return job;
        }

        return mentorAiJobRepository
                .findFirstByTrackIdAndJobTypeOrderByCreatedAtDescIdDesc(trackId, MentorAiJob.TYPE_SKILLS)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "No AI skill draft found for track: " + trackId
                ));
    }

    private void ensureNoCyclesInTrack(UUID trackId) {
        List<Skill> skills = skillRepository.findByTrackIdAndActiveTrue(trackId);
        List<SkillDependency> dependencies = dependencyRepository.findByTrackId(trackId);

        Map<UUID, Integer> inDegree = new HashMap<>();
        Map<UUID, List<UUID>> adj = new HashMap<>();
        for (Skill s : skills) {
            inDegree.put(s.getId(), 0);
            adj.put(s.getId(), new ArrayList<>());
        }
        for (SkillDependency d : dependencies) {
            UUID p = d.getPrerequisiteSkill().getId();
            UUID dep = d.getDependentSkill().getId();
            if (inDegree.containsKey(p) && inDegree.containsKey(dep)) {
                adj.get(p).add(dep);
                inDegree.put(dep, inDegree.get(dep) + 1);
            }
        }

        Queue<UUID> queue = new ArrayDeque<>();
        for (Map.Entry<UUID, Integer> entry : inDegree.entrySet()) {
            if (entry.getValue() == 0) {
                queue.add(entry.getKey());
            }
        }

        int visited = 0;
        while (!queue.isEmpty()) {
            UUID curr = queue.poll();
            visited++;
            for (UUID next : adj.get(curr)) {
                int deg = inDegree.get(next) - 1;
                inDegree.put(next, deg);
                if (deg == 0) queue.add(next);
            }
        }

        if (visited != skills.size()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Approved dependencies would create a circular dependency in the skill DAG"
            );
        }
    }

    void evictTrackCaches(Track track) {
        skillGraphCacheService.evictTrack(track.getId());
        mentorRoadmapCacheService.evictTrack(track.getId());
        roadmapStructureCacheService.evictRoadmapStructure(track.getSlug());
    }

    public MentorProfile getRequiredMentorProfile(Authentication authentication) {
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }

        User user = userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authenticated user not found"));

        return mentorProfileRepository.findByUserId(user.getId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Mentor profile not found. Create a mentor profile first via POST /api/mentor/profile"
                ));
    }

    public Track getOwnedTrack(UUID trackId, MentorProfile mentor) {
        Track track = trackRepository.findById(trackId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Track not found: " + trackId));
        if (track.getMentor() == null || !track.getMentor().getId().equals(mentor.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to manage this track");
        }
        return track;
    }

    private MentorAiJobResponse toJobResponse(MentorAiJob job) {
        return new MentorAiJobResponse(
                job.getId(),
                job.getJobType(),
                job.getTrack().getId(),
                job.getSkill() != null ? job.getSkill().getId() : null,
                job.getStatus(),
                parseJson(job.getDraftPayload()),
                job.getErrorMessage(),
                job.getRetryCount() != null ? job.getRetryCount() : 0,
                job.getCreatedAt(),
                job.getUpdatedAt(),
                job.getCompletedAt()
        );
    }

    private String serializePayload(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to serialize AI payload");
        }
    }

    private JsonNode parseJson(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return objectMapper.readTree(raw);
        } catch (Exception ex) {
            return null;
        }
    }

    private String textOrNull(JsonNode node) {
        if (node == null || node.isNull()) return null;
        String text = node.asText();
        return text != null && !text.isBlank() ? text.trim() : null;
    }

    private UUID parseOptionalUuid(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return UUID.fromString(value.trim());
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid UUID: " + value);
        }
    }

    String normalizeSlug(String slug) {
        return slug.trim().toLowerCase(Locale.ROOT);
    }

    String normalizeDifficulty(String difficulty) {
        String normalized = difficulty.trim().toUpperCase(Locale.ROOT);
        if (!VALID_DIFFICULTIES.contains(normalized)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid difficulty level. Allowed values: BEGINNER, INTERMEDIATE, ADVANCED"
            );
        }
        return normalized;
    }
}
