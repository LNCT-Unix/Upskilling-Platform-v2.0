-- Prevent duplicate concurrent IN_PROGRESS assessment attempts for the same student and track
CREATE UNIQUE INDEX IF NOT EXISTS uq_assessment_attempts_user_track_in_progress
    ON assessment_attempts (user_id, track_id)
    WHERE status = 'IN_PROGRESS';
