-- Index strategy (prisma/INDEX_STRATEGY.md), step 4 of 15: drop jobs (status)
--
-- Redundant once step 2 exists: (status) is the leftmost prefix of (status, created_at DESC),
-- which serves every status-only filter and count. Removed from schema.prisma in f3ac071.
--
-- DROP INDEX CONCURRENTLY waits for queries using the index to finish and blocks
-- neither reads nor writes.
-- The only statement in this file, with no BEGIN/COMMIT: Postgres refuses
-- CONCURRENTLY inside a transaction block, and a multi-statement file runs as one.
-- IF EXISTS: a no-op where the index is already gone. No data is touched.

DROP INDEX CONCURRENTLY IF EXISTS "jobs_status_idx";
