-- Index strategy (prisma/INDEX_STRATEGY.md), step 8 of 15: partial job_applications (candidate_id) for busy statuses
--
-- The "has a job in progress or is hired" anti-join in the talent pool (listPeople,
-- getPeopleCounts) and in getMatchedCandidates. The predicate is
-- ACTIVE_APPLICATION_STATUSES + 'hired' (schemas/AdminSchemas.ts): change both together.
-- tests/integration/indexes.test.ts checks they match.
-- schema.prisma declares the name and column only (Prisma can't express WHERE).
--
-- CREATE INDEX CONCURRENTLY builds without blocking reads or writes (SHARE UPDATE
-- EXCLUSIVE lock); it waits for transactions already running on the table to finish.
-- The only statement in this file, with no BEGIN/COMMIT: Postgres refuses
-- CONCURRENTLY inside a transaction block, and a multi-statement file runs as one.
-- IF NOT EXISTS: a no-op where the index already exists. If a build fails it leaves an
-- INVALID index under this name; step 15 then stops the deploy (INDEX_STRATEGY.md, "Failed builds").

CREATE INDEX CONCURRENTLY IF NOT EXISTS "job_applications_busy_candidate_idx" ON "job_applications" ("candidate_id") WHERE "status" IN ('pending', 'under_review', 'shortlisted', 'submitted', 'interview', 'hired');
