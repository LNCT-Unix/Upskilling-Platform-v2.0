package com.aiupskillingplatform.services.skillUnlockQs;

import com.aiupskillingplatform.entities.MilestoneQuestion;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.entities.UserSkillMastery;
import com.aiupskillingplatform.repositories.MilestoneQuestionRepository;
import com.aiupskillingplatform.repositories.SkillRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.repositories.UserSkillMasteryRepository;
import com.aiupskillingplatform.services.mentor.LearningActivityService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class SkillQuestionService {

    private final SkillRepository skillRepository;
    private final MilestoneQuestionRepository milestoneQuestionRepository;
    private final UserRepository userRepository;
    private final UserSkillMasteryRepository masteryRepository;
    private final LearningActivityService learningActivityService;

    public List<Map<String, Object>> getSkillQuestions(String skillId) {
        Skill skill = resolveSkill(skillId);
        List<MilestoneQuestion> activeQuestions = milestoneQuestionRepository.findBySkillIdAndIsActiveTrue(skill.getId());

        if (activeQuestions.size() < 5) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Insufficient active questions available for skill: " + skill.getName());
        }
    
        List<Map<String, Object>> response = new ArrayList<>(5);
        for (int i = 0; i < 5; i++) {
            MilestoneQuestion q = activeQuestions.get(i);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", q.getId().toString());
            item.put("questionText", q.getQuestionText());
            item.put("options", q.getOptions() != null ? q.getOptions() : Collections.emptyMap());
            item.put("correctAnswer", q.getCorrectAnswer());
            item.put("difficulty", q.getDifficulty() != null ? q.getDifficulty() : "BEGINNER");
            response.add(item);
        }
        return response;
    }

    @Transactional
    public Map<String, Object> unlockSkill(String skillId, String userEmail) {
        User user = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
        Skill skill = resolveSkill(skillId);
        String status = unlockSkill(user, skill);

        return Map.of(
                "skillId", skill.getId().toString(),
                "slug", skill.getSlug(),
                "status", status
        );
    }

    @Transactional
    public String unlockSkill(User user, Skill skill) {
        UserSkillMastery mastery = masteryRepository.findByUserIdAndSkillId(user.getId(), skill.getId())
                .orElseGet(() -> {
                    UserSkillMastery created = new UserSkillMastery();
                    created.setUser(user);
                    created.setSkill(skill);
                    created.setCreatedAt(Instant.now());
                    return created;
                });

        if (mastery.getStatus() == null || "LOCKED".equalsIgnoreCase(mastery.getStatus())) {
            mastery.setStatus("UNLOCKED");
            mastery.setUpdatedAt(Instant.now());
            masteryRepository.save(mastery);
        }

        learningActivityService.recordActivity(
                user.getId(),
                skill.getTrack() != null ? skill.getTrack().getId() : null,
                skill.getId(),
                "SKILL_UNLOCK",
                skill.getId().toString()
        );

        return mastery.getStatus();
    }

    private Skill resolveSkill(String identifier) {
        if (identifier == null || identifier.trim().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "skillId is required");
        }
        String trimmed = identifier.trim();
        try {
            UUID uuid = UUID.fromString(trimmed);
            return skillRepository.findById(uuid)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Skill not found with id: " + trimmed));
        } catch (IllegalArgumentException e) {
            return skillRepository.findBySlug(trimmed)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Skill not found with slug: " + trimmed));
        }
    }
}
