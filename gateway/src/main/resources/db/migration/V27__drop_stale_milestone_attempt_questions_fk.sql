-- Fix: Drop stale Hibernate-generated foreign key constraint pointing to table "questions"
ALTER TABLE milestone_attempt_questions
    DROP CONSTRAINT IF EXISTS fkq393xi6en2tlu6yxy9xrdsgj;

ALTER TABLE milestone_attempt_questions
    DROP CONSTRAINT IF EXISTS fklwswjnw707smp3rrukd9fkqrv;
