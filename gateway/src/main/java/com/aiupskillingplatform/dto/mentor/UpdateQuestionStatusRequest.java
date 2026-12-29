package com.aiupskillingplatform.dto.mentor;

import jakarta.validation.constraints.NotNull;

public record UpdateQuestionStatusRequest(
        @NotNull(message = "active flag is required")
        Boolean active
) {}
