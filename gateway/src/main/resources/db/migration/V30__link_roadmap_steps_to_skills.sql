-- =============================================================================
-- Migration V30: Link Roadmap steps to Skill Graph skills (1:1)
-- =============================================================================

ALTER TABLE steps
    ADD COLUMN IF NOT EXISTS skill_id UUID REFERENCES skills(id) ON DELETE SET NULL;

WITH step_skill_mapping (step_id, skill_slug) AS (
    VALUES
        (1, 'variables-data-types'),
        (2, 'operators-expressions'),
        (3, 'conditional-statements'),
        (4, 'loops'),
        (5, 'methods-functions'),
        (6, 'arrays-strings'),
        (7, 'classes-objects'),
        (8, 'encapsulation'),
        (9, 'inheritance'),
        (10, 'polymorphism'),
        (11, 'abstraction-interfaces'),
        (12, 'exception-handling'),
        (13, 'list-set-map'),
        (14, 'hashmap-internals'),
        (15, 'sorting-searching'),
        (16, 'relational-database-concepts'),
        (17, 'sql-fundamentals'),
        (18, 'joins-subqueries'),
        (19, 'primary-foreign-keys'),
        (20, 'database-normalization'),
        (21, 'transactions-acid-properties'),
        (22, 'how-internet-works'),
        (23, 'client-server-architecture'),
        (24, 'http-https'),
        (25, 'rest-api-architecture'),
        (26, 'http-methods-status-codes'),
        (27, 'authentication-authorization'),
        (28, 'spring-framework-ioc'),
        (29, 'dependency-injection-spring-beans'),
        (30, 'spring-boot-auto-configuration'),
        (31, 'spring-data-jpa-hibernate'),
        (32, 'unit-integration-testing'),
        (33, 'docker-cicd')
)
UPDATE steps s
SET skill_id = sk.id
FROM step_skill_mapping m
JOIN skills sk ON sk.slug = m.skill_slug
WHERE s.id = m.step_id
  AND (s.skill_id IS NULL OR s.skill_id <> sk.id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_steps_skill_unique
    ON steps(skill_id)
    WHERE skill_id IS NOT NULL;
