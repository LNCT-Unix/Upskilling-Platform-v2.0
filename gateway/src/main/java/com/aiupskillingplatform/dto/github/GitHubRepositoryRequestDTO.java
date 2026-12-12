package com.aiupskillingplatform.dto.github;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record GitHubRepositoryRequestDTO(
        @NotBlank(message = "Repository URL is required")
        @Size(max = 500, message = "Repository URL must not exceed 500 characters")
        String repoUrl
) {}
