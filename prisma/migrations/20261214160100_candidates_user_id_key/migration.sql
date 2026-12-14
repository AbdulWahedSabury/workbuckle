-- Candidate ↔ User, step 2 of 3: one candidate profile per user.
--
-- NULLs are distinct in a Postgres unique index, so any number of guests is allowed.
-- Also the foreign key's index: it serves lookups by user and the check on user delete.
--
-- The only statement in this file, with no BEGIN/COMMIT: Postgres refuses CONCURRENTLY
-- inside a transaction block, and a multi-statement file runs as one. A failed build
-- leaves an INVALID index under this name; step 3 then stops the deploy.

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "candidates_user_id_key" ON "candidates" ("user_id");
