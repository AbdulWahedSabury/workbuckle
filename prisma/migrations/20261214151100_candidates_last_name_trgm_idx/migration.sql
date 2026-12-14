-- Index strategy (prisma/INDEX_STRATEGY.md), step 12 of 15: trigram GIN on candidates (last_name)
--
-- As step 11, for last_name.
--
-- CREATE INDEX CONCURRENTLY builds without blocking reads or writes (SHARE UPDATE
-- EXCLUSIVE lock); it waits for transactions already running on the table to finish.
-- The only statement in this file, with no BEGIN/COMMIT: Postgres refuses
-- CONCURRENTLY inside a transaction block, and a multi-statement file runs as one.
-- IF NOT EXISTS: a no-op where the index already exists. If a build fails it leaves an
-- INVALID index under this name; step 15 then stops the deploy (INDEX_STRATEGY.md, "Failed builds").

CREATE INDEX CONCURRENTLY IF NOT EXISTS "candidates_last_name_trgm_idx" ON "candidates" USING GIN ("last_name" gin_trgm_ops);
