package com.aiupskillingplatform.controllers.github;

import com.aiupskillingplatform.dto.github.GitHubVerificationStatusResponse;
import com.aiupskillingplatform.dto.github.StartGitHubVerificationRequest;
import com.aiupskillingplatform.dto.github.SubmitGitHubVerificationRequest;
import com.aiupskillingplatform.services.github.GitHubVerificationService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/github/verify")
@RequiredArgsConstructor
public class GitHubVerificationController {

    private final GitHubVerificationService gitHubVerificationService;

    @PostMapping(
            value = "/start",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE
    )
    public ResponseEntity<String> startVerification(
            @Valid @RequestBody StartGitHubVerificationRequest request,
            Authentication authentication
    ) {
        return gitHubVerificationService.startVerification(request, authentication);
    }

    @PostMapping(
            value = "/{sessionId}/submit",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE
    )
    public ResponseEntity<String> submitAnswers(
            @PathVariable String sessionId,
            @Valid @RequestBody SubmitGitHubVerificationRequest request,
            Authentication authentication
    ) {
        return gitHubVerificationService.submitAnswers(sessionId, request, authentication);
    }

    @GetMapping(value = "/sessions/{sessionId}/status", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<GitHubVerificationStatusResponse> getSessionStatus(
            @PathVariable String sessionId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(gitHubVerificationService.getSessionStatus(sessionId, authentication));
    }

    @GetMapping(value = "/sessions", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<List<GitHubVerificationStatusResponse>> getMySessions(Authentication authentication) {
        return ResponseEntity.ok(gitHubVerificationService.getUserSessions(authentication));
    }
}
