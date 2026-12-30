package com.aiupskillingplatform.controllers.mentor;

import com.aiupskillingplatform.dto.dag.SkillDependencyResponseDTO;
import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.services.mentor.TrackService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/mentor/tracks")
@RequiredArgsConstructor
public class MentorTrackController {

    private final TrackService trackService;

    @GetMapping
    public ResponseEntity<List<TrackResponse>> getTracks(Authentication authentication) {
        return ResponseEntity.ok(trackService.getMentorTracks(authentication));
    }

    @GetMapping("/{id}/skills")
    public ResponseEntity<List<SkillResponse>> getTrackSkills(
            @PathVariable UUID id,
            Authentication authentication
    ) {
        return ResponseEntity.ok(trackService.getTrackSkills(id, authentication));
    }

    @PostMapping
    public ResponseEntity<TrackResponse> createTrack(
            @Valid @RequestBody CreateTrackRequest request,
            Authentication authentication
    ) {
        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(trackService.createTrack(request, authentication));
    }

    @PostMapping("/{id}/skills")
    public ResponseEntity<SkillResponse> addSkill(
            @PathVariable UUID id,
            @Valid @RequestBody CreateSkillRequest request,
            Authentication authentication
    ) {
        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(trackService.addSkill(id, request, authentication));
    }

    @PutMapping("/{id}/skills/{skillId}")
    public ResponseEntity<SkillResponse> updateSkill(
            @PathVariable UUID id,
            @PathVariable UUID skillId,
            @Valid @RequestBody CreateSkillRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(trackService.updateSkill(id, skillId, request, authentication));
    }

    @PostMapping("/{id}/skills/{skillId}/prerequisites")
    public ResponseEntity<List<SkillDependencyResponseDTO>> addPrerequisites(
            @PathVariable UUID id,
            @PathVariable UUID skillId,
            @Valid @RequestBody AddPrerequisitesRequest request,
            Authentication authentication
    ) {
        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(trackService.addPrerequisites(id, skillId, request, authentication));
    }

    @DeleteMapping("/{id}/skills/{skillId}")
    public ResponseEntity<Void> removeSkill(
            @PathVariable UUID id,
            @PathVariable UUID skillId,
            Authentication authentication
    ) {
        trackService.removeSkill(id, skillId, authentication);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/publish")
    public ResponseEntity<TrackPublishResponse> publishTrack(
            @PathVariable UUID id,
            Authentication authentication
    ) {
        return ResponseEntity.ok(trackService.publishTrack(id, authentication));
    }
}
