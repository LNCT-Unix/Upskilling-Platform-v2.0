
-- Migration V39: Mentor Skill Management (Track Ownership, Assignments & Requests)
-- Changes:
--   1. Alter tracks this add created_by, visibility, and scope name uniqueness per owner
--   2. Create mentor_track_assignments this links mentors to pre-existing PUBLIC tracks
--   3. Create mentor_track_requests this tracks mentor requests for custom tracks


-- 1. Track ownership & visibility
ALTER TABLE tracks
    ADD COLUMN IF NOT EXISTS created_by UUID,
    ADD COLUMN IF NOT EXISTS visibility VARCHAR(20) NOT NULL DEFAULT 'PUBLIC';

ALTER TABLE tracks
    DROP CONSTRAINT IF EXISTS fk_tracks_created_by;

ALTER TABLE tracks
    ADD CONSTRAINT fk_tracks_created_by
        FOREIGN KEY (created_by)
        REFERENCES mentor_profiles(id)
        ON DELETE SET NULL;

ALTER TABLE tracks
    DROP CONSTRAINT IF EXISTS chk_tracks_visibility;

ALTER TABLE tracks
    ADD CONSTRAINT chk_tracks_visibility
        CHECK (visibility IN ('PUBLIC', 'MENTOR_ONLY'));

-- Allow different mentors to create tracks with the same display name (e.g. "Frontend")
-- while keeping public track names unique and each mentor's own track names unique.
ALTER TABLE tracks
    DROP CONSTRAINT IF EXISTS tracks_name_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tracks_public_name
    ON tracks (LOWER(name))
    WHERE created_by IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tracks_mentor_name
    ON tracks (created_by, LOWER(name))
    WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tracks_created_by
    ON tracks(created_by);

CREATE INDEX IF NOT EXISTS idx_tracks_visibility
    ON tracks(visibility);

-- 2. Pre-existing PUBLIC tracks assigned by a mentor to their students ("Add Track")
CREATE TABLE IF NOT EXISTS mentor_track_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mentor_id UUID NOT NULL,
    track_id UUID NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_mentor_track_assignments_mentor
        FOREIGN KEY (mentor_id)
        REFERENCES mentor_profiles(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_mentor_track_assignments_track
        FOREIGN KEY (track_id)
        REFERENCES tracks(id)
        ON DELETE CASCADE,

    CONSTRAINT uq_mentor_track_assignments_pair
        UNIQUE (mentor_id, track_id)
);

CREATE INDEX IF NOT EXISTS idx_mentor_track_assignments_mentor_id
    ON mentor_track_assignments(mentor_id);

CREATE INDEX IF NOT EXISTS idx_mentor_track_assignments_track_id
    ON mentor_track_assignments(track_id);

-- 3. Mentor requests for platform/admin to build a custom track ("Generate Request")
CREATE TABLE IF NOT EXISTS mentor_track_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mentor_id UUID NOT NULL,
    requested_title VARCHAR(150) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    fulfilled_track_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_mentor_track_requests_mentor
        FOREIGN KEY (mentor_id)
        REFERENCES mentor_profiles(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_mentor_track_requests_fulfilled_track
        FOREIGN KEY (fulfilled_track_id)
        REFERENCES tracks(id)
        ON DELETE SET NULL,

    CONSTRAINT chk_mentor_track_requests_status
        CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'))
);

CREATE INDEX IF NOT EXISTS idx_mentor_track_requests_mentor_id
    ON mentor_track_requests(mentor_id);

CREATE INDEX IF NOT EXISTS idx_mentor_track_requests_status
    ON mentor_track_requests(status);
