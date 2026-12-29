package com.aiupskillingplatform.dto.mentor;

import jakarta.validation.constraints.NotBlank;

import java.util.UUID;

public record UpsertSkillResourceRequest(
        UUID resourceId,

        @NotBlank(message = "Resource type is required")
        String type,

        @NotBlank(message = "Resource title is required")
        String title,

        String url,

        String description,

        Boolean approved
) {}
