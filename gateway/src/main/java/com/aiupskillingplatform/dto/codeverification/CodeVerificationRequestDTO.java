package com.aiupskillingplatform.dto.codeverification;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record CodeVerificationRequestDTO(
        @NotNull(message = "Question ID is required")
        UUID questionId,

        @NotBlank(message = "Repository URL is required")
        @Size(max = 500, message = "Repository URL must not exceed 500 characters")
        String repoUrl,

        @Size(max = 30, message = "Language must not exceed 30 characters")
        String language,

        String stdin
) {}
