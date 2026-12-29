-- Drop legacy Hibernate-generated check constraint that only allowed ('USER', 'ADMIN')
-- and conflicted with V37 chk_users_role ('USER', 'MENTOR', 'ADMIN').
ALTER TABLE users
DROP CONSTRAINT IF EXISTS users_role_check;
