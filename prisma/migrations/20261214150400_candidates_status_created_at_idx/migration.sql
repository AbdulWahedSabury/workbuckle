-- Index strategy (prisma/INDEX_STRATEGY.md), step 5 of 15: candidates (status, created_at DESC)
--
-- Admin talent pool (listPeople): WHERE status = ... ORDER BY created_at DESC LIMIT 20.
-- Without it Postgres sorts every open candidate (1M rows: 128 ms, 6 ms with it).
--
-- CREATE INDEX CONCURRENTLY builds without blocking reads or writes (SHARE UPDATE
-- EXCLUSIVE lock); it waits for transactions already running on the table to finish.
-- The only statement in this file, with no BEGIN/COMMIT: Postgres refuses
-- CONCURRENTLY inside a transaction block, and a multi-statement file runs as one.
-- IF NOT EXISTS: a no-op where the index already exists. If a build fails it leaves an
-- INVALID index under this name; step 15 then stops the deploy (INDEX_STRATEGY.md, "Failed builds").

CREATE INDEX CONCURRENTLY IF NOT EXISTS "candidates_status_created_at_idx" ON "candidates" ("status", "created_at" DESC);
