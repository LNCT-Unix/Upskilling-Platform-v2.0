package com.aiupskillingplatform.entities;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "student_learning_activity",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_learning_activity_dedupe_key", columnNames = "dedupe_key")
        }
)
@Getter
@Setter
@NoArgsConstructor
public class StudentLearningActivity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "track_id")
    private Track track;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "skill_id")
    private Skill skill;

    @Column(name = "activity_type", length = 50, nullable = false)
    private String activityType;

    @Column(name = "dedupe_key", length = 160, nullable = false)
    private String dedupeKey;

    @Column(name = "occurred_at", nullable = false)
    private Instant occurredAt = Instant.now();
}
