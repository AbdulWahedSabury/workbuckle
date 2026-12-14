-- Index strategy (prisma/INDEX_STRATEGY.md), step 6 of 15: drop candidates (status)
--
-- Redundant once step 5 exists: (status) is its leftmost prefix.
--
-- DROP INDEX CONCURRENTLY waits for queries using the index to finish and blocks
-- neither reads nor writes.
-- The only statement in this file, with no BEGIN/COMMIT: Postgres refuses
-- CONCURRENTLY inside a transaction block, and a multi-statement file runs as one.
-- IF EXISTS: a no-op where the index is already gone. No data is touched.

DROP INDEX CONCURRENTLY IF EXISTS "candidates_status_idx";
