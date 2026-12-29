package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.entities.*;
import com.aiupskillingplatform.repositories.QuestionRepository;
import com.aiupskillingplatform.repositories.SkillRepository;
import com.aiupskillingplatform.repositories.SkillResourceRepository;
import com.aiupskillingplatform.services.roadmap.MentorRoadmapCacheService;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class MentorContentService {

    private final MentorAiService mentorAiService;
    private final SkillRepository skillRepository;
    private final SkillResourceRepository skillResourceRepository;
    private final QuestionRepository questionRepository;
    private final MentorRoadmapCacheService mentorRoadmapCacheService;
    private final ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public List<SkillResourceResponse> getSkillResources(
            UUID trackId,
            UUID skillId,
            Authentication authentication
    ) {
        MentorProfile mentor = mentorAiService.getRequiredMentorProfile(authentication);
        mentorAiService.getOwnedTrack(trackId, mentor);
        getOwnedSkill(trackId, skillId);

        return skillResourceRepository.findBySkillIdOrderByCreatedAtAsc(skillId)
                .stream()
                .map(this::toResourceResponse)
                .toList();
    }

    @Transactional
    public SkillResourceResponse upsertSkillResource(
            UUID trackId,
            UUID skillId,
            UpsertSkillResourceRequest request,
            Authentication authentication
    ) {
        MentorProfile mentor = mentorAiService.getRequiredMentorProfile(authentication);
        mentorAiService.getOwnedTrack(trackId, mentor);
        Skill skill = getOwnedSkill(trackId, skillId);

        String url = trimToNull(request.url());
        String description = trimToNull(request.description());
        if (url == null && description == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Resource must have either a url or text description/notes"
            );
        }

        SkillResource resource;
        if (request.resourceId() != null) {
            resource = skillResourceRepository.findById(request.resourceId())
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND,
                            "Skill resource not found: " + request.resourceId()
                    ));
            if (!resource.getSkill().getId().equals(skillId)) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Resource does not belong to this skill");
            }
        } else {
            resource = new SkillResource();
            resource.setSkill(skill);
            resource.setCreatedBy(mentor.getUser());
        }

        resource.setType(request.type().trim().toUpperCase(Locale.ROOT));
        resource.setTitle(request.title().trim());
        resource.setUrl(url);
        resource.setDescription(description);
        if (request.approved() != null) {
            resource.setApproved(request.approved());
        } else if (request.resourceId() == null) {
            resource.setApproved(true);
        }

        SkillResource saved = skillResourceRepository.save(resource);
        mentorRoadmapCacheService.evictTrack(trackId);
        return toResourceResponse(saved);
    }

    @Transactional
    public MentorAiJobResponse generateSkillAssessments(
            UUID trackId,
            UUID skillId,
            GenerateSkillAssessmentsRequest request,
            Authentication authentication
    ) {
        MentorProfile mentor = mentorAiService.getRequiredMentorProfile(authentication);
        Track track = mentorAiService.getOwnedTrack(trackId, mentor);
        Skill skill = getOwnedSkill(trackId, skillId);

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("jobType", MentorAiJob.TYPE_ASSESSMENTS);
        payload.put("mentorId", mentor.getId().toString());
        payload.put("trackId", track.getId().toString());
        payload.put("trackName", track.getName());
        payload.put("skillId", skill.getId().toString());
        payload.put("skillName", skill.getName());
        payload.put("skillDescription", skill.getDescription() != null ? skill.getDescription() : "");
        payload.put("difficultyLevel", skill.getDifficultyLevel() != null ? skill.getDifficultyLevel() : "BEGINNER");
        payload.put("questionCount", request != null && request.questionCount() != null ? request.questionCount() : 5);
        payload.put("prompt", request != null && request.prompt() != null ? request.prompt() : "");

        return mentorAiService.createAndPublishJob(MentorAiJob.TYPE_ASSESSMENTS, track, skill, mentor, payload);
    }

    @Transactional(readOnly = true)
    public List<MentorAssessmentQuestionDTO> getSkillAssessments(
            UUID trackId,
            UUID skillId,
            Authentication authentication
    ) {
        MentorProfile mentor = mentorAiService.getRequiredMentorProfile(authentication);
        mentorAiService.getOwnedTrack(trackId, mentor);
        getOwnedSkill(trackId, skillId);

        return questionRepository.findAllBySkillId(skillId)
                .stream()
                .map(this::toQuestionDTO)
                .toList();
    }

    @Transactional
    public MentorAssessmentQuestionDTO updateQuestionStatus(
            UUID trackId,
            UUID skillId,
            UUID questionId,
            UpdateQuestionStatusRequest request,
            Authentication authentication
    ) {
        MentorProfile mentor = mentorAiService.getRequiredMentorProfile(authentication);
        mentorAiService.getOwnedTrack(trackId, mentor);
        getOwnedSkill(trackId, skillId);

        Question question = questionRepository.findById(questionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Question not found: " + questionId));

        boolean belongsToSkill = questionRepository.findSkillsByQuestionId(questionId).stream()
                .anyMatch(s -> s.getId().equals(skillId));
        if (!belongsToSkill) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Question does not belong to this skill");
        }

        question.setActive(Boolean.TRUE.equals(request.active()));
        question.setUpdatedAt(Instant.now());
        return toQuestionDTO(questionRepository.save(question));
    }

    private MentorAssessmentQuestionDTO toQuestionDTO(Question q) {
        return new MentorAssessmentQuestionDTO(
                q.getId(),
                q.getQuestionText(),
                q.getQuestionType(),
                parseOptions(q.getOptionData()),
                q.getCorrectAnswer(),
                q.getExplanation(),
                q.getDifficulty(),
                q.getDifficultyParameter(),
                q.isActive(),
                q.getCreatedAt()
        );
    }

    private Skill getOwnedSkill(UUID trackId, UUID skillId) {
        Skill skill = skillRepository.findByIdAndActiveTrue(skillId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Skill not found or inactive: " + skillId));
        if (!skill.getTrack().getId().equals(trackId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Skill does not belong to this track: " + skillId);
        }
        return skill;
    }

    private SkillResourceResponse toResourceResponse(SkillResource r) {
        return new SkillResourceResponse(
                r.getId(),
                r.getSkill().getId(),
                r.getType(),
                r.getTitle(),
                r.getUrl(),
                r.getDescription(),
                r.isApproved(),
                r.getCreatedAt(),
                r.getUpdatedAt()
        );
    }

    private Object parseOptions(String optionData) {
        if (optionData == null || optionData.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(optionData, Object.class);
        } catch (Exception e) {
            return optionData;
        }
    }

    private String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
