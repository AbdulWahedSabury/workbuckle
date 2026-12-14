-- Index strategy (prisma/INDEX_STRATEGY.md), step 3 of 15: jobs (updated_at DESC)
--
-- Reconciles drift (DATABASE_AUDIT.md H1), as step 2. Serves the admin jobs list default
-- order (newest edit first) and the sitemap.
--
-- CREATE INDEX CONCURRENTLY builds without blocking reads or writes (SHARE UPDATE
-- EXCLUSIVE lock); it waits for transactions already running on the table to finish.
-- The only statement in this file, with no BEGIN/COMMIT: Postgres refuses
-- CONCURRENTLY inside a transaction block, and a multi-statement file runs as one.
-- IF NOT EXISTS: a no-op where the index already exists. If a build fails it leaves an
-- INVALID index under this name; step 15 then stops the deploy (INDEX_STRATEGY.md, "Failed builds").

CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_updated_at_idx" ON "jobs" ("updated_at" DESC);
