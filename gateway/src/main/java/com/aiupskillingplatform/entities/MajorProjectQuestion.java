package com.aiupskillingplatform.entities;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(
        name = "major_project_questions",
        uniqueConstraints = {
                @UniqueConstraint(
                        name = "uq_major_project_questions_track_number",
                        columnNames = {"track_id", "question_number"}
                )
        },
        indexes = {
                @Index(
                        name = "idx_major_project_questions_track",
                        columnList = "track_id"
                )
        }
)
@Getter
@Setter
@NoArgsConstructor
public class MajorProjectQuestion {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(
            name = "track_id",
            nullable = false,
            foreignKey = @ForeignKey(name = "fk_major_project_questions_track")
    )
    private Track track;

    @Column(name = "question_number", nullable = false)
    private Integer questionNumber;

    @Column(name = "title", length = 200, nullable = false)
    private String title;

    @Column(name = "question_text", columnDefinition = "TEXT", nullable = false)
    private String questionText;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "requirements", columnDefinition = "jsonb", nullable = false)
    private List<String> requirements = new ArrayList<>();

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
