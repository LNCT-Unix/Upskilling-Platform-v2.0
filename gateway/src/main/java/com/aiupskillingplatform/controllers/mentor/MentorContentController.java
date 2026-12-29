package com.aiupskillingplatform.controllers.mentor;

import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.services.mentor.MentorContentService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/mentor/tracks/{trackId}/skills/{skillId}")
@RequiredArgsConstructor
public class MentorContentController {

    private final MentorContentService mentorContentService;

    @GetMapping("/resources")
    public ResponseEntity<List<SkillResourceResponse>> getSkillResources(
            @PathVariable UUID trackId,
            @PathVariable UUID skillId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(mentorContentService.getSkillResources(trackId, skillId, authentication));
    }

    @PostMapping("/resources")
    public ResponseEntity<SkillResourceResponse> upsertSkillResource(
            @PathVariable UUID trackId,
            @PathVariable UUID skillId,
            @Valid @RequestBody UpsertSkillResourceRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(mentorContentService.upsertSkillResource(trackId, skillId, request, authentication));
    }

    @PostMapping("/ai/assessments")
    public ResponseEntity<MentorAiJobResponse> generateSkillAssessments(
            @PathVariable UUID trackId,
            @PathVariable UUID skillId,
            @RequestBody(required = false) GenerateSkillAssessmentsRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(mentorContentService.generateSkillAssessments(trackId, skillId, request, authentication));
    }

    @GetMapping("/assessments")
    public ResponseEntity<List<MentorAssessmentQuestionDTO>> getSkillAssessments(
            @PathVariable UUID trackId,
            @PathVariable UUID skillId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(mentorContentService.getSkillAssessments(trackId, skillId, authentication));
    }

    @PatchMapping("/assessments/{questionId}")
    public ResponseEntity<MentorAssessmentQuestionDTO> updateQuestionStatus(
            @PathVariable UUID trackId,
            @PathVariable UUID skillId,
            @PathVariable UUID questionId,
            @Valid @RequestBody UpdateQuestionStatusRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(mentorContentService.updateQuestionStatus(
                trackId, skillId, questionId, request, authentication
        ));
    }
}
