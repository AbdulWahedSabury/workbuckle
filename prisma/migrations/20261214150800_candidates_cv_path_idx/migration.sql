-- Index strategy (prisma/INDEX_STRATEGY.md), step 9 of 15: candidates (cv_path)
--
-- removeCvsIfUnused (lib/admin/cv-files.ts) runs cv_path IN (...) on every person,
-- application and job delete (DATABASE_AUDIT.md M7). Was a sequential scan.
--
-- CREATE INDEX CONCURRENTLY builds without blocking reads or writes (SHARE UPDATE
-- EXCLUSIVE lock); it waits for transactions already running on the table to finish.
-- The only statement in this file, with no BEGIN/COMMIT: Postgres refuses
-- CONCURRENTLY inside a transaction block, and a multi-statement file runs as one.
-- IF NOT EXISTS: a no-op where the index already exists. If a build fails it leaves an
-- INVALID index under this name; step 15 then stops the deploy (INDEX_STRATEGY.md, "Failed builds").

CREATE INDEX CONCURRENTLY IF NOT EXISTS "candidates_cv_path_idx" ON "candidates" ("cv_path");
