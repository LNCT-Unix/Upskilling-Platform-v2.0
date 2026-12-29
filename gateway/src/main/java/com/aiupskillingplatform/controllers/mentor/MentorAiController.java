package com.aiupskillingplatform.controllers.mentor;

import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.services.mentor.MentorAiService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/mentor")
@RequiredArgsConstructor
public class MentorAiController {

    private final MentorAiService mentorAiService;

    @PostMapping("/tracks/{trackId}/ai/skills")
    public ResponseEntity<MentorAiJobResponse> requestSkillGeneration(
            @PathVariable UUID trackId,
            @RequestBody(required = false) GenerateTrackSuggestionsRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(mentorAiService.requestSkillGeneration(trackId, request, authentication));
    }

    @GetMapping("/tracks/{trackId}/ai/draft")
    public ResponseEntity<MentorAiJobResponse> getDraft(
            @PathVariable UUID trackId,
            @RequestParam(required = false) UUID jobId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(mentorAiService.getDraft(trackId, jobId, authentication));
    }

    @PutMapping("/tracks/{trackId}/ai/draft")
    public ResponseEntity<MentorAiJobResponse> updateDraft(
            @PathVariable UUID trackId,
            @RequestParam(required = false) UUID jobId,
            @Valid @RequestBody UpdateAiSkillDraftRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(mentorAiService.updateDraft(trackId, jobId, request, authentication));
    }

    @PostMapping("/tracks/{trackId}/ai/draft/approve")
    public ResponseEntity<ApproveAiSkillDraftResponse> approveDraft(
            @PathVariable UUID trackId,
            @RequestParam(required = false) UUID jobId,
            @RequestParam(required = false) UUID defaultCategoryId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(mentorAiService.approveDraft(trackId, jobId, defaultCategoryId, authentication));
    }

    @DeleteMapping("/tracks/{trackId}/ai/draft")
    public ResponseEntity<Void> rejectDraft(
            @PathVariable UUID trackId,
            @RequestParam(required = false) UUID jobId,
            Authentication authentication
    ) {
        mentorAiService.rejectDraft(trackId, jobId, authentication);
        return ResponseEntity.noContent().build();
    }
}
