package com.aiupskillingplatform.dto.mentor;

import com.aiupskillingplatform.enums.Role;

import java.util.Set;
import java.util.UUID;

public record MentorOnboardResponse(
        UUID userId,
        String email,
        Set<Role> roles,
        boolean roleAdded,
        boolean profileCreated,
        MentorProfileResponse profile,
        String message
) {}
