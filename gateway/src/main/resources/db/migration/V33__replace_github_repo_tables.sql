-- Replace legacy github_repositories and linked_repositories tables
-- with a single per-user, per-track repository configuration table.

DROP TABLE IF EXISTS linked_repositories CASCADE;
DROP TABLE IF EXISTS github_repositories CASCADE;

CREATE TABLE IF NOT EXISTS user_track_repositories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track_id UUID NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    repo_url VARCHAR(500) NOT NULL,
    owner VARCHAR(100) NOT NULL,
    repo_name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_track_repositories_user_track UNIQUE (user_id, track_id)
);

CREATE INDEX IF NOT EXISTS idx_user_track_repositories_user_id ON user_track_repositories(user_id);
CREATE INDEX IF NOT EXISTS idx_user_track_repositories_track_id ON user_track_repositories(track_id);
