package com.aiupskillingplatform.entities;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "mentor_student_links",
        uniqueConstraints = {
                @UniqueConstraint(
                        name = "uq_mentor_student_links_pair",
                        columnNames = {"mentor_id", "student_id"}
                )
        },
        indexes = {
                @Index(name = "idx_mentor_student_links_mentor_id", columnList = "mentor_id"),
                @Index(name = "idx_mentor_student_links_student_id", columnList = "student_id")
        }
)
@Getter
@Setter
@NoArgsConstructor
public class MentorStudentLink {

    public static final String STATUS_ACTIVE = "ACTIVE";
    public static final String STATUS_REVOKED = "REVOKED";

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(
            name = "mentor_id",
            nullable = false,
            foreignKey = @ForeignKey(name = "fk_mentor_student_links_mentor")
    )
    private MentorProfile mentor;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(
            name = "student_id",
            nullable = false,
            foreignKey = @ForeignKey(name = "fk_mentor_student_links_student")
    )
    private User student;

    @Column(name = "status", length = 20, nullable = false)
    private String status = STATUS_ACTIVE;

    @Column(name = "linked_at", nullable = false)
    private Instant linkedAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.linkedAt == null) {
            this.linkedAt = now;
        }
        this.updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }
}
