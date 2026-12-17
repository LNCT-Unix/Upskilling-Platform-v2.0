-- Align NUMERIC columns with Java Double fields (Hibernate float(53) / PostgreSQL DOUBLE PRECISION)
-- so Hibernate schema validation (ddl-auto=validate) passes without altering entity behavior.
ALTER TABLE questions
    ALTER COLUMN difficulty_parameter TYPE DOUBLE PRECISION
    USING difficulty_parameter::double precision;

ALTER TABLE user_skill_mastery
    ALTER COLUMN mastery_score TYPE DOUBLE PRECISION
    USING mastery_score::double precision;
