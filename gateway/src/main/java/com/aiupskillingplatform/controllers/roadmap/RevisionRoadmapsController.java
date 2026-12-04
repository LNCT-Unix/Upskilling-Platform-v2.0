package com.aiupskillingplatform.controllers.roadmap;

import com.aiupskillingplatform.dto.revisionroadmaps.GenerateRevisionRoadmapRequest;
import com.aiupskillingplatform.dto.revisionroadmaps.UpdateRevisionChecklistRequest;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.services.roadmap.RoadmapServiceClient;
import com.aiupskillingplatform.services.roadmap.RevisionRoadmapsService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/revision-roadmaps")
@RequiredArgsConstructor
public class RevisionRoadmapsController {

    private final RevisionRoadmapsService revisionRoadmapsService;
    private final RoadmapServiceClient roadmapServiceClient;
    private final UserRepository userRepository;

    @PostMapping(value = "/milestone-failed", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> generateRevisionRoadmap(
            @RequestBody(required = false) GenerateRevisionRoadmapRequest request,
            Authentication authentication
    ) {
        User user = getAuthenticatedUser(authentication);
        return revisionRoadmapsService.generateForFailedAttempt(user, request);
    }

    @GetMapping(value = "/me", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> getMyRevisionRoadmaps(
            @RequestParam(required = false) String skillSlug,
            @RequestParam(required = false) String skillId,
            @RequestParam(required = false) Boolean includeArchived,
            Authentication authentication
    ) {
        User user = getAuthenticatedUser(authentication);
        return roadmapServiceClient.getAdaptations(user.getId().toString(), skillSlug, skillId, includeArchived);
    }

    @PatchMapping(
            value = "/{adaptationId}/checklist",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE
    )
    public ResponseEntity<String> updateChecklistItem(
            @PathVariable String adaptationId,
            @RequestBody UpdateRevisionChecklistRequest request,
            Authentication authentication
    ) {
        User user = getAuthenticatedUser(authentication);
        return roadmapServiceClient.updateChecklist(adaptationId, user.getId().toString(), request);
    }

    private User getAuthenticatedUser(Authentication auth) {
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        return userRepository.findByEmail(auth.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
    }
}
