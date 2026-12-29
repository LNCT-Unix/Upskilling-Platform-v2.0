package com.aiupskillingplatform.dto.mentor;

import jakarta.validation.constraints.NotEmpty;

import java.util.List;
import java.util.UUID;

public record AddPrerequisitesRequest(
        @NotEmpty(message = "At least one prerequisite skill ID is required")
        List<UUID> prerequisiteSkillIds
) {}
