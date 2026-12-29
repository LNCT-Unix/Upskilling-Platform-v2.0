package com.aiupskillingplatform.entities;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "student_track_enrollments",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_student_track_enrollment", columnNames = {"student_id", "track_id"})
        }
)
@Getter
@Setter
@NoArgsConstructor
public class StudentTrackEnrollment {

    public static final String STATUS_ACTIVE = "ACTIVE";
    public static final String STATUS_DROPPED = "DROPPED";

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "student_id", nullable = false)
    private User student;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "track_id", nullable = false)
    private Track track;

    @Column(name = "status", length = 20, nullable = false)
    private String status = STATUS_ACTIVE;

    @Column(name = "enrolled_at", nullable = false)
    private Instant enrolledAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.enrolledAt == null) this.enrolledAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }
}
