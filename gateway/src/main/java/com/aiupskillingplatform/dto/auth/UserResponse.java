package com.aiupskillingplatform.dto.auth;

import com.aiupskillingplatform.enums.Role;
import java.util.Set;
import java.util.UUID;

public record UserResponse(
        UUID id,
        String email,
        String fullName,
        String username,
        Role role,
        Role activeRole,
        Set<Role> roles
) {
    public UserResponse(UUID id, String email, String fullName, String username, Role role) {
        this(id, email, fullName, username, role, role, role != null ? Set.of(role) : Set.of());
    }

    public UserResponse(UUID id, String email, String fullName, String username, Role role, Set<Role> roles) {
        this(id, email, fullName, username, role, role, roles);
    }
}
