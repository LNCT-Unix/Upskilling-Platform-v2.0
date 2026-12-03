-- =============================================================================
-- Migration V29: Scope roadmap categories to tracks
-- =============================================================================

ALTER TABLE categories
    ADD COLUMN IF NOT EXISTS track_id UUID REFERENCES tracks(id) ON DELETE CASCADE;

UPDATE categories
SET track_id = (SELECT id FROM tracks WHERE slug = 'backend-development' LIMIT 1)
WHERE track_id IS NULL;

ALTER TABLE categories
    ALTER COLUMN track_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_categories_track ON categories(track_id);
