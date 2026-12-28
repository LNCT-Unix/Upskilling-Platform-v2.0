package com.aiupskillingplatform.dto.mentor;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record JoinMentorRequest(
        @NotBlank(message = "Mentor key is required")
        @Size(max = 20, message = "Mentor key must be at most 20 characters")
        String mentorKey
) {}
