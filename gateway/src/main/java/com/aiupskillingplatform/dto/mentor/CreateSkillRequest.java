package com.aiupskillingplatform.dto.mentor;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record CreateSkillRequest(
        @NotBlank(message = "Skill name is required")
        String name,

        @NotBlank(message = "Skill slug is required")
        String slug,

        @NotNull(message = "Category ID is required")
        UUID categoryId,

        String description,

        @NotBlank(message = "Difficulty level is required")
        String difficultyLevel,

        Integer sortOrder
) {}
