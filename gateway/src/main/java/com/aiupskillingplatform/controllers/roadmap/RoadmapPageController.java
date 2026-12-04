package com.aiupskillingplatform.controllers.roadmap;

import com.aiupskillingplatform.dto.roadmap.UpdateProgressRequestDTO;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.services.roadmap.RoadmapServiceClient;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/roadmap")
@RequiredArgsConstructor
public class RoadmapPageController {

    private final RoadmapServiceClient roadmapServiceClient;
    private final UserRepository userRepository;

    @GetMapping
    public ResponseEntity<String> getRoadmapStructure(
            @RequestParam(defaultValue = "backend-development") String track) {
        return roadmapServiceClient.getStructure(track);
    }

    @GetMapping("/progress")
    public ResponseEntity<String> getUserProgress(
            @RequestParam(defaultValue = "backend-development") String track,
            Authentication authentication) {
        return roadmapServiceClient.getProgress(track, getCurrentUserId(authentication));
    }

    @PutMapping("/progress/{topicKey}")
    public ResponseEntity<String> updateProgress(
            @PathVariable String topicKey,
            @RequestParam(defaultValue = "backend-development") String track,
            @RequestBody UpdateProgressRequestDTO request,
            Authentication authentication) {
        return roadmapServiceClient.updateProgress(track, topicKey, getCurrentUserId(authentication), request);
    }

    @GetMapping("/topics/{topicKey}/resources")
    public ResponseEntity<String> getTopicResources(
            @PathVariable String topicKey,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String track) {
        return roadmapServiceClient.getResources(track, topicKey, type);
    }

    private String getCurrentUserId(Authentication auth) {
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        return userRepository.findByEmail(auth.getName())
                .map(user -> user.getId().toString())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
    }
}
