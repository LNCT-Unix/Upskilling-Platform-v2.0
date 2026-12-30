package com.aiupskillingplatform.entities;

import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, unique = true)
    private String email;

    private String passwordHash;

    @Column(nullable = false)
    private String fullName;

    @Column(unique = true, length = 50)
    private String username;

    private String profilePictureUrl;

    private String bio;

    private String phoneNumber;

    private boolean emailVerified = false;

    @Enumerated(EnumType.STRING)
    private UserStatus status = UserStatus.ACTIVE;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Role role = Role.USER;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "user_roles", joinColumns = @JoinColumn(name = "user_id"))
    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false, length = 50)
    private Set<Role> roles = new LinkedHashSet<>();

    public void setRole(Role role) {
        this.role = role;
        if (this.roles == null) {
            this.roles = new LinkedHashSet<>();
        }
        this.roles.clear();
        if (role != null) {
            this.roles.add(role);
        }
    }

    public boolean hasRole(Role targetRole) {
        if (targetRole == null) {
            return false;
        }
        if (this.roles != null && !this.roles.isEmpty()) {
            return this.roles.contains(targetRole);
        }
        return this.role == targetRole;
    }

    public void addRole(Role newRole) {
        if (newRole == null) {
            return;
        }
        if (this.roles == null) {
            this.roles = new LinkedHashSet<>();
        }
        if (this.roles.isEmpty() && this.role != null) {
            this.roles.add(this.role);
        }
        this.roles.add(newRole);
        this.role = resolvePrimaryRole();
    }

    public Set<Role> getEffectiveRoles() {
        Set<Role> effective = new LinkedHashSet<>();
        if (this.roles != null && !this.roles.isEmpty()) {
            effective.addAll(this.roles);
        } else if (this.role != null) {
            effective.add(this.role);
        }
        return Collections.unmodifiableSet(effective);
    }

    /**
     * Derives the legacy single-role value deterministically from the authoritative
     * roles collection using precedence: ADMIN > MENTOR > USER.
     */
    public Role resolvePrimaryRole() {
        Set<Role> effective = getEffectiveRoles();
        if (effective.contains(Role.ADMIN)) {
            return Role.ADMIN;
        }
        if (effective.contains(Role.MENTOR)) {
            return Role.MENTOR;
        }
        if (effective.contains(Role.USER)) {
            return Role.USER;
        }
        return Role.USER;
    }

    @PrePersist
    @PreUpdate
    private void syncRolesBeforeSave() {
        if (this.roles == null) {
            this.roles = new LinkedHashSet<>();
        }
        if (this.roles.isEmpty() && this.role != null) {
            this.roles.add(this.role);
        }
        this.role = resolvePrimaryRole();
    }


    @Column(name = "github_id", unique = true)
    private String githubId;


    private Instant createdAt = Instant.now();

    private Instant updatedAt = Instant.now();

    private Instant deletedAt;
}