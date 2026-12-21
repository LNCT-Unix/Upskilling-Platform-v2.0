package com.aiupskillingplatform.dto.github;

import jakarta.validation.constraints.NotEmpty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SubmitGitHubVerificationRequest {

    private String submissionId;

    @NotEmpty(message = "userAnswers is required")
    private List<String> userAnswers;
}
