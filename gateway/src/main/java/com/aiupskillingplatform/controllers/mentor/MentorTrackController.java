package com.aiupskillingplatform.controllers.mentor;

import com.aiupskillingplatform.dto.mentor.CreateTrackRequest;
import com.aiupskillingplatform.dto.mentor.TrackResponse;
import com.aiupskillingplatform.services.mentor.TrackService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/mentor/tracks")
@RequiredArgsConstructor
public class MentorTrackController {

    private final TrackService trackService;

    @PostMapping
    public ResponseEntity<TrackResponse> createTrack(
            @Valid @RequestBody CreateTrackRequest request
    ) {
        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(trackService.createTrack(request));
    }
}