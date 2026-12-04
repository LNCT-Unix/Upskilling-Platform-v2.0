-- =========================================================================
-- Migration V30: Remove unused V12 roadmap tables and milestone node_id FKs
-- Active roadmap UI and resources use V20/V29 tables (categories, steps,
-- topics, resources, user_progress); milestones map directly via skill_id.
-- =========================================================================

ALTER TABLE milestone_questions
    DROP COLUMN IF EXISTS node_id CASCADE;

ALTER TABLE milestone_attempts
    DROP COLUMN IF EXISTS node_id CASCADE;

DROP TABLE IF EXISTS user_roadmap_progress CASCADE;
DROP TABLE IF EXISTS roadmap_nodes CASCADE;
DROP TABLE IF EXISTS skill_roadmaps CASCADE;
