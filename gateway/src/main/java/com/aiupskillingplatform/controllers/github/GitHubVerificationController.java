package com.aiupskillingplatform.controllers.github;

import com.aiupskillingplatform.dto.github.GitHubVerificationStatusResponse;
import com.aiupskillingplatform.dto.github.StartGitHubVerificationRequest;
import com.aiupskillingplatform.dto.github.SubmitGitHubVerificationRequest;
import com.aiupskillingplatform.services.github.GitHubVerificationService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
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
    public ResponseEntity<GitHubVerificationStatusResponse> startVerification(
            @Valid @RequestBody StartGitHubVerificationRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(gitHubVerificationService.startVerification(request, authentication));
    }

    @PostMapping(
            value = "/{sessionId}/submit",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE
    )
    public ResponseEntity<GitHubVerificationStatusResponse> submitAnswers(
            @PathVariable String sessionId,
            @Valid @RequestBody SubmitGitHubVerificationRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(gitHubVerificationService.submitAnswers(sessionId, request, authentication));
    }

    @GetMapping(value = "/requests/{requestId}/status", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<GitHubVerificationStatusResponse> getRequestStatus(
            @PathVariable String requestId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(gitHubVerificationService.getRequestStatus(requestId, authentication));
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
