package com.aiupskillingplatform.controllers.mentor;

import com.aiupskillingplatform.dto.mentor.*;
import com.aiupskillingplatform.services.mentor.MentorService;
import com.aiupskillingplatform.services.mentor.TrackService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/mentor")
@RequiredArgsConstructor
public class MentorController {

    private final MentorService mentorService;
    private final TrackService trackService;

    @GetMapping("/categories")
    public ResponseEntity<List<SkillCategoryResponse>> getCategories() {
        return ResponseEntity.ok(trackService.getCategories());
    }

    @PostMapping("/onboard")
    public ResponseEntity<MentorOnboardResponse> onboard(Authentication authentication) {
        MentorOnboardResponse response = mentorService.onboardMentor(authentication);
        HttpStatus status = (response.roleAdded() || response.profileCreated())
                ? HttpStatus.CREATED
                : HttpStatus.OK;
        return ResponseEntity.status(status).body(response);
    }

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

    @GetMapping("/dashboard")
    public ResponseEntity<MentorDashboardResponse> getDashboard(Authentication authentication) {
        return ResponseEntity.ok(mentorService.getDashboard(authentication));
    }
}
