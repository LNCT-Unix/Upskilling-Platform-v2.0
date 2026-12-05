package com.aiupskillingplatform.controllers.milestone;

import com.aiupskillingplatform.entities.MilestoneQuestion;
import com.aiupskillingplatform.entities.Skill;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.entities.UserSkillMastery;
import com.aiupskillingplatform.repositories.MilestoneQuestionRepository;
import com.aiupskillingplatform.repositories.SkillRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.repositories.UserSkillMasteryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/skills")
@RequiredArgsConstructor
public class SkillQuestionController {

    private final SkillRepository skillRepository;
    private final MilestoneQuestionRepository milestoneQuestionRepository;
    private final UserRepository userRepository;
    private final UserSkillMasteryRepository masteryRepository;

    @GetMapping("/{skillId}/questions")
    public ResponseEntity<List<Map<String, Object>>> getSkillQuestions(
            @PathVariable String skillId,
            @RequestParam(defaultValue = "5") int limit) {

        Skill skill = resolveSkill(skillId);
        List<MilestoneQuestion> activeQuestions = milestoneQuestionRepository.findBySkillIdAndIsActiveTrue(skill.getId());

        if (activeQuestions.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND,
                    "No active questions available for skill: " + skill.getName());
        }

        int cappedLimit = Math.max(1, Math.min(limit, activeQuestions.size()));
        List<Map<String, Object>> response = new ArrayList<>(cappedLimit);
        for (int i = 0; i < cappedLimit; i++) {
            MilestoneQuestion q = activeQuestions.get(i);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", q.getId().toString());
            item.put("questionText", q.getQuestionText());
            item.put("options", q.getOptions() != null ? q.getOptions() : Collections.emptyMap());
            item.put("correctAnswer", q.getCorrectAnswer());
            item.put("difficulty", q.getDifficulty() != null ? q.getDifficulty() : "BEGINNER");
            response.add(item);
        }

        return ResponseEntity.ok(response);
    }

    @PatchMapping("/{skillId}/unlock")
    public ResponseEntity<Map<String, Object>> unlockSkill(
            @PathVariable String skillId,
            Authentication authentication) {

        User user = getCurrentUser(authentication);
        Skill skill = resolveSkill(skillId);

        UserSkillMastery mastery = masteryRepository.findByUserIdAndSkillId(user.getId(), skill.getId())
                .orElseGet(() -> {
                    UserSkillMastery created = new UserSkillMastery();
                    created.setUser(user);
                    created.setSkill(skill);
                    return created;
                });

        if (mastery.getStatus() == null || "LOCKED".equalsIgnoreCase(mastery.getStatus())) {
            mastery.setStatus("UNLOCKED");
            mastery.setUpdatedAt(Instant.now());
            masteryRepository.save(mastery);
        }

        return ResponseEntity.ok(Map.of(
                "skillId", skill.getId().toString(),
                "slug", skill.getSlug(),
                "status", mastery.getStatus()
        ));
    }

    private User getCurrentUser(Authentication auth) {
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        return userRepository.findByEmail(auth.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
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
