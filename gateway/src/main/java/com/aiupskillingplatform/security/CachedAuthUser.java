package com.aiupskillingplatform.security;

import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;

import java.io.Serializable;
import java.util.UUID;

public record CachedAuthUser(
        UUID id,
        String email,
        Role role,
        UserStatus status
) implements Serializable {}
