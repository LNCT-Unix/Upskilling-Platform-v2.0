package com.aiupskillingplatform.security;

import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;

import java.io.Serializable;
import java.util.Set;
import java.util.UUID;

public record CachedAuthUser(
        UUID id,
        String email,
        Role role,
        Set<Role> roles,
        UserStatus status
) implements Serializable {
    public CachedAuthUser(UUID id, String email, Role role, UserStatus status) {
        this(id, email, role, role != null ? Set.of(role) : Set.of(), status);
    }

    public Set<Role> effectiveRoles() {
        if (roles != null && !roles.isEmpty()) {
            return roles;
        }
        return role != null ? Set.of(role) : Set.of();
    }
}
