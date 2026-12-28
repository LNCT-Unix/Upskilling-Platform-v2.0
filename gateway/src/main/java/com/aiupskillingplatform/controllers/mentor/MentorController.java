package com.aiupskillingplatform.controllers.mentor;

import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.services.mentor.MentorService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/mentor")
@RequiredArgsConstructor
public class MentorController {

    private final MentorService mentorService;

    @PostMapping("/profile")
    public ResponseEntity<MentorProfileResponse> createOrGetProfile(Authentication authentication) {
        MentorService.ProfileResult result = mentorService.createOrGetProfile(authentication);
        HttpStatus status = result.created() ? HttpStatus.CREATED : HttpStatus.OK;
        return ResponseEntity.status(status).body(result.profile());
    }

    @GetMapping("/profile")
    public ResponseEntity<MentorProfileResponse> getProfile(Authentication authentication) {
        return ResponseEntity.ok(mentorService.getProfile(authentication));
    }

    @PostMapping("/join")
    public ResponseEntity<JoinMentorResponse> joinMentor(
            @Valid @RequestBody JoinMentorRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(mentorService.joinMentor(request, authentication));
    }

    @GetMapping("/students")
    public ResponseEntity<List<MentorStudentSummaryDTO>> getStudents(Authentication authentication) {
        return ResponseEntity.ok(mentorService.getStudents(authentication));
    }

    @GetMapping("/students/{studentId}")
    public ResponseEntity<MentorStudentDetailDTO> getStudentDetail(
            @PathVariable UUID studentId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(mentorService.getStudentDetail(studentId, authentication));
    }

    @GetMapping("/dashboard")
    public ResponseEntity<MentorDashboardResponse> getDashboard(Authentication authentication) {
        return ResponseEntity.ok(mentorService.getDashboard(authentication));
    }
}
