package com.aiupskillingplatform.controllers.skillUnlockQs;

import com.aiupskillingplatform.services.skillUnlockQs.SkillQuestionService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/skills")
@RequiredArgsConstructor
public class SkillQuestionController {

    private final SkillQuestionService skillQuestionService;

    @GetMapping("/{skillId}/questions")
    public ResponseEntity<List<Map<String, Object>>> getSkillQuestions(
            @PathVariable String skillId) {
        return ResponseEntity.ok(skillQuestionService.getSkillQuestions(skillId));
    }

    @PatchMapping("/{skillId}/unlock")
    public ResponseEntity<Map<String, Object>> unlockSkill(
            @PathVariable String skillId,
            Authentication authentication) {
        return ResponseEntity.ok(skillQuestionService.unlockSkill(skillId, authentication.getName()));
    }
}
