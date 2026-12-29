-- Consolidated Migration V40: Mentor Track Builder, AI Jobs, Resources, Enrollment & Learning Activity

-- 1. Mentor track builder columns on existing tracks table
ALTER TABLE tracks
    ADD COLUMN IF NOT EXISTS mentor_id UUID NULL,
    ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
    ADD COLUMN IF NOT EXISTS is_validated BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS last_validated_at TIMESTAMPTZ NULL;

ALTER TABLE tracks
    DROP CONSTRAINT IF EXISTS fk_tracks_mentor;

ALTER TABLE tracks
    ADD CONSTRAINT fk_tracks_mentor
        FOREIGN KEY (mentor_id)
        REFERENCES mentor_profiles(id)
        ON DELETE CASCADE;

ALTER TABLE tracks
    DROP CONSTRAINT IF EXISTS chk_tracks_status;

ALTER TABLE tracks
    ADD CONSTRAINT chk_tracks_status
        CHECK (status IN ('DRAFT', 'PUBLISHED'));

CREATE INDEX IF NOT EXISTS idx_tracks_mentor_id
    ON tracks(mentor_id);

-- 2. Async Kafka AI jobs & editable drafts
CREATE TABLE IF NOT EXISTS mentor_ai_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_type VARCHAR(30) NOT NULL,
    track_id UUID NOT NULL,
    skill_id UUID NULL,
    mentor_id UUID NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'QUEUED',
    request_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    draft_payload JSONB NULL,
    error_message TEXT NULL,
    retry_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ NULL,

    CONSTRAINT fk_mentor_ai_jobs_track
        FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
    CONSTRAINT fk_mentor_ai_jobs_skill
        FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE SET NULL,
    CONSTRAINT fk_mentor_ai_jobs_mentor
        FOREIGN KEY (mentor_id) REFERENCES mentor_profiles(id) ON DELETE CASCADE,
    CONSTRAINT chk_mentor_ai_jobs_type
        CHECK (job_type IN ('SKILLS', 'CONTENT', 'ASSESSMENTS')),
    CONSTRAINT chk_mentor_ai_jobs_status
        CHECK (status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'APPROVED', 'REJECTED', 'FAILED')),
    CONSTRAINT chk_mentor_ai_jobs_retry_non_negative
        CHECK (retry_count >= 0)
);

CREATE INDEX IF NOT EXISTS idx_mentor_ai_jobs_track_type_created
    ON mentor_ai_jobs(track_id, job_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mentor_ai_jobs_mentor_id
    ON mentor_ai_jobs(mentor_id);

-- 3. Mentor-managed skill resources & notes
CREATE TABLE IF NOT EXISTS skill_resources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    skill_id UUID NOT NULL,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(500) NOT NULL,
    url VARCHAR(1000) NULL,
    description TEXT NULL,
    is_approved BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_skill_resources_skill
        FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE,
    CONSTRAINT fk_skill_resources_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT chk_skill_resources_url_or_content
        CHECK (
            NULLIF(BTRIM(url), '') IS NOT NULL
            OR NULLIF(BTRIM(description), '') IS NOT NULL
        )
);

CREATE INDEX IF NOT EXISTS idx_skill_resources_skill_id
    ON skill_resources(skill_id);

-- 4. Explicit per-track student enrollment
CREATE TABLE IF NOT EXISTS student_track_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL,
    track_id UUID NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_student_track_enrollments_student
        FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_student_track_enrollments_track
        FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
    CONSTRAINT uq_student_track_enrollment
        UNIQUE (student_id, track_id),
    CONSTRAINT chk_student_track_enrollment_status
        CHECK (status IN ('ACTIVE', 'DROPPED'))
);

CREATE INDEX IF NOT EXISTS idx_student_track_enrollments_track_id
    ON student_track_enrollments(track_id);
CREATE INDEX IF NOT EXISTS idx_student_track_enrollments_student_id
    ON student_track_enrollments(student_id);

-- 5. Timestamped learning activity events
CREATE TABLE IF NOT EXISTS student_learning_activity (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    track_id UUID NULL,
    skill_id UUID NULL,
    activity_type VARCHAR(50) NOT NULL,
    dedupe_key VARCHAR(160) NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_learning_activity_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_learning_activity_track
        FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE SET NULL,
    CONSTRAINT fk_learning_activity_skill
        FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE SET NULL,
    CONSTRAINT uq_learning_activity_dedupe_key
        UNIQUE (dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_learning_activity_user_time
    ON student_learning_activity(user_id, occurred_at ASC);
CREATE INDEX IF NOT EXISTS idx_learning_activity_user_track_time
    ON student_learning_activity(user_id, track_id, occurred_at ASC);
