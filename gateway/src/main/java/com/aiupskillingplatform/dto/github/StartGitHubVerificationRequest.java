package com.aiupskillingplatform.dto.github;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class StartGitHubVerificationRequest {

    @Size(max = 500, message = "repoUrl must be at most 500 characters")
    private String repoUrl;

    @Size(max = 120, message = "track must be at most 120 characters")
    private String track;

    @Size(max = 120, message = "branch must be at most 120 characters")
    private String branch;

    @Size(max = 300, message = "targetPath must be at most 300 characters")
    private String targetPath;

    @Size(max = 200, message = "topicOrMilestone must be at most 200 characters")
    private String topicOrMilestone;

    @Size(max = 2000, message = "taskDescription must be at most 2000 characters")
    private String taskDescription;

    private String requestId;

    private String skillId;

    private String skillSlug;
}
