package com.aiupskillingplatform.dto.mentor;

import jakarta.validation.constraints.NotBlank;

public record CreateTrackRequest(
        @NotBlank(message = "Track name is required")
        String name,

        @NotBlank(message = "Track slug is required")
        String slug,

        String description,

        Boolean active
) {} 