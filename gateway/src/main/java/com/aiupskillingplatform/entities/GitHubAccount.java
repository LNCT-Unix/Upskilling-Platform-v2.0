package com.aiupskillingplatform.entities;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "github_accounts",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_github_accounts_user", columnNames = "user_id"),
                @UniqueConstraint(name = "uq_github_accounts_github_user_id", columnNames = "github_user_id")
        }
)
@Getter
@Setter
@NoArgsConstructor
public class GitHubAccount {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "github_user_id", nullable = false, length = 255)
    private String githubUserId;

    @Column(name = "username", nullable = false, length = 100)
    private String username;

    @Column(name = "encrypted_access_token", nullable = false, columnDefinition = "TEXT")
    private String encryptedAccessToken;

    @Column(name = "scopes", length = 255)
    private String scopes;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();
}
