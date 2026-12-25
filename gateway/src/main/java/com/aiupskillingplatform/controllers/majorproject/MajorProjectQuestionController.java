package com.aiupskillingplatform.controllers.majorproject;

import com.aiupskillingplatform.dto.majorproject.MajorProjectApiResponse;
import com.aiupskillingplatform.dto.majorproject.MajorProjectQuestionResponseDTO;
import com.aiupskillingplatform.services.majorproject.MajorProjectQuestionService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/major-projects")
@RequiredArgsConstructor
public class MajorProjectQuestionController {

    private final MajorProjectQuestionService majorProjectQuestionService;

    @GetMapping("/random")
    public ResponseEntity<MajorProjectApiResponse<MajorProjectQuestionResponseDTO>> getRandomQuestion(
            @RequestParam UUID trackId,
            Authentication authentication
    ) {
        MajorProjectQuestionResponseDTO question =
                majorProjectQuestionService.getRandomQuestion(trackId, authentication);

        return ResponseEntity.ok(
                MajorProjectApiResponse.ok(
                        "Random major project question fetched successfully",
                        question
                )
        );
    }
}
