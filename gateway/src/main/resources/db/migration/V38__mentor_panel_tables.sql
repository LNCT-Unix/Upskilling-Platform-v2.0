-- Migration V38: Mentor Panel Tables (Mentor Key & Student-Mentor Linking)
-- Tables:
-- 1. mentor_profiles this stores the unique mentor key generated once per mentor
--   2. mentor_student_links - M:N junction linking students to mentors
-

CREATE TABLE IF NOT EXISTS mentor_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    mentor_key VARCHAR(20) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_mentor_profiles_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT uq_mentor_profiles_user
        UNIQUE (user_id),

    CONSTRAINT uq_mentor_profiles_mentor_key
        UNIQUE (mentor_key)
);

CREATE TABLE IF NOT EXISTS mentor_student_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mentor_id UUID NOT NULL,
    student_id UUID NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_mentor_student_links_mentor
        FOREIGN KEY (mentor_id)
        REFERENCES mentor_profiles(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_mentor_student_links_student
        FOREIGN KEY (student_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT uq_mentor_student_links_pair
        UNIQUE (mentor_id, student_id),

    CONSTRAINT chk_mentor_student_links_status
        CHECK (status IN ('ACTIVE', 'REVOKED'))
);

CREATE INDEX IF NOT EXISTS idx_mentor_profiles_mentor_key
    ON mentor_profiles(mentor_key);

CREATE INDEX IF NOT EXISTS idx_mentor_student_links_mentor_id
    ON mentor_student_links(mentor_id);

CREATE INDEX IF NOT EXISTS idx_mentor_student_links_student_id
    ON mentor_student_links(student_id);
