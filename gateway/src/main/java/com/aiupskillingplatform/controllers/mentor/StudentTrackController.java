package com.aiupskillingplatform.controllers.mentor;

import com.aiupskillingplatform.dto.mentor.StudentTrackDiscoveryDTO;
import com.aiupskillingplatform.dto.mentor.StudentTrackEnrollmentResponse;
import com.aiupskillingplatform.services.mentor.StudentTrackService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class StudentTrackController {

    private final StudentTrackService studentTrackService;

    @GetMapping("/api/student/tracks")
    public ResponseEntity<List<StudentTrackDiscoveryDTO>> discoverTracks(Authentication authentication) {
        return ResponseEntity.ok(studentTrackService.discoverTracks(authentication));
    }

    @PostMapping("/api/tracks/{trackId}/enroll")
    public ResponseEntity<StudentTrackEnrollmentResponse> enrollInTrack(
            @PathVariable UUID trackId,
            Authentication authentication
    ) {
        StudentTrackService.EnrollmentResult result = studentTrackService.enrollInTrack(trackId, authentication);
        HttpStatus status = result.created() ? HttpStatus.CREATED : HttpStatus.OK;
        return ResponseEntity.status(status).body(result.response());
    }
}
