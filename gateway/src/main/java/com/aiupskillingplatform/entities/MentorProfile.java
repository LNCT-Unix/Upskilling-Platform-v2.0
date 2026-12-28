package com.aiupskillingplatform.entities;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "mentor_profiles",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_mentor_profiles_user", columnNames = "user_id"),
                @UniqueConstraint(name = "uq_mentor_profiles_mentor_key", columnNames = "mentor_key")
        },
        indexes = {
                @Index(name = "idx_mentor_profiles_mentor_key", columnList = "mentor_key")
        }
)
@Getter
@Setter
@NoArgsConstructor
public class MentorProfile {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(
            name = "user_id",
            nullable = false,
            foreignKey = @ForeignKey(name = "fk_mentor_profiles_user")
    )
    private User user;

    @Column(name = "mentor_key", length = 20, nullable = false)
    private String mentorKey;

    @Column(name = "is_active", nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.createdAt == null) {
            this.createdAt = now;
        }
        this.updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }
}
