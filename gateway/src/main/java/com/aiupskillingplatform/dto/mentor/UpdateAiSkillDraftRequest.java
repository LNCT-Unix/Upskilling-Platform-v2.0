package com.aiupskillingplatform.dto.mentor;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;
import java.util.UUID;

public record UpdateAiSkillDraftRequest(
        @NotEmpty(message = "At least one skill is required in the draft")
        @Valid
        List<DraftSkillItem> skills
) {
    public record DraftSkillItem(
            @NotBlank(message = "Skill name is required")
            String name,

            @NotBlank(message = "Skill slug is required")
            String slug,

            @NotNull(message = "Category ID is required")
            UUID categoryId,

            String description,

            @NotBlank(message = "Difficulty level is required")
            String difficultyLevel,

            Integer sortOrder,

            List<String> prerequisiteSlugs
    ) {}
}
