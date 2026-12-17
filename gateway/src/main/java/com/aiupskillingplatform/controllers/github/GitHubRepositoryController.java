package com.aiupskillingplatform.controllers.github;

import com.aiupskillingplatform.dto.github.GitHubRepositoryRequestDTO;
import com.aiupskillingplatform.dto.github.GitHubRepositoryResponseDTO;
import com.aiupskillingplatform.services.github.GitHubRepositoryService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/github/repository")
@RequiredArgsConstructor
public class GitHubRepositoryController {

    private final GitHubRepositoryService gitHubRepositoryService;

    @PostMapping
    public ResponseEntity<GitHubRepositoryResponseDTO> createRepository(
            @Valid @RequestBody GitHubRepositoryRequestDTO request,
            Authentication authentication
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(gitHubRepositoryService.createRepository(request, authentication));
    }

    @GetMapping
    public ResponseEntity<GitHubRepositoryResponseDTO> getRepository(
            @RequestParam String track,
            Authentication authentication
    ) {
        return ResponseEntity.ok(gitHubRepositoryService.getRepository(track, authentication));
    }

    @GetMapping("/all")
    public ResponseEntity<List<GitHubRepositoryResponseDTO>> getAllRepositories(Authentication authentication) {
        return ResponseEntity.ok(gitHubRepositoryService.getAllRepositories(authentication));
    }

    @PutMapping
    public ResponseEntity<GitHubRepositoryResponseDTO> updateRepository(
            @Valid @RequestBody GitHubRepositoryRequestDTO request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(gitHubRepositoryService.updateRepository(request, authentication));
    }

    @DeleteMapping
    public ResponseEntity<Map<String, String>> deleteRepository(
            @RequestParam String track,
            Authentication authentication
    ) {
        gitHubRepositoryService.deleteRepository(track, authentication);
        return ResponseEntity.ok(Map.of("message", "GitHub repository deleted successfully"));
    }
}
