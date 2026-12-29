package com.aiupskillingplatform.controllers.mentor;

import com.aiupskillingplatform.dto.mentor.DetailedStudentProgressResponse;
import com.aiupskillingplatform.dto.mentor.TrackStudentSummaryDTO;
import com.aiupskillingplatform.services.mentor.MentorMonitoringService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/mentor")
@RequiredArgsConstructor
public class MentorMonitoringController {

    private final MentorMonitoringService monitoringService;

    @GetMapping("/tracks/{trackId}/students")
    public ResponseEntity<List<TrackStudentSummaryDTO>> getTrackStudents(
            @PathVariable UUID trackId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(monitoringService.getTrackStudents(trackId, authentication));
    }

    @GetMapping("/students/{studentId}/progress")
    public ResponseEntity<DetailedStudentProgressResponse> getDetailedStudentProgress(
            @PathVariable UUID studentId,
            @RequestParam(required = false) UUID trackId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(monitoringService.getDetailedStudentProgress(studentId, trackId, authentication));
    }
}
