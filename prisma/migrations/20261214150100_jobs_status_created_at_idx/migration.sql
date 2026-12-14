-- Index strategy (prisma/INDEX_STRATEGY.md), step 2 of 15: jobs (status, created_at DESC)
--
-- Reconciles drift (DATABASE_AUDIT.md H1): schema.prisma declares this index but no
-- migration created it, so databases built by migrate deploy (and possibly production)
-- lack it. Serves the public /jobs list: WHERE status = 'published' ORDER BY created_at DESC.
--
-- CREATE INDEX CONCURRENTLY builds without blocking reads or writes (SHARE UPDATE
-- EXCLUSIVE lock); it waits for transactions already running on the table to finish.
-- The only statement in this file, with no BEGIN/COMMIT: Postgres refuses
-- CONCURRENTLY inside a transaction block, and a multi-statement file runs as one.
-- IF NOT EXISTS: a no-op where the index already exists. If a build fails it leaves an
-- INVALID index under this name; step 15 then stops the deploy (INDEX_STRATEGY.md, "Failed builds").

CREATE INDEX CONCURRENTLY IF NOT EXISTS "jobs_status_created_at_idx" ON "jobs" ("status", "created_at" DESC);
