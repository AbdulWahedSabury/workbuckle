-- Index strategy (prisma/INDEX_STRATEGY.md), step 7 of 15: partial candidates (talent_profile_at DESC)
--
-- Public talent pool (lib/talent-pool/public-talent.ts): WHERE status = 'open' AND
-- talent_profile IS NOT NULL ORDER BY talent_profile_at DESC. Partial, so it holds only
-- the rows that page can show. The WHERE must match that query's filter exactly.
-- schema.prisma declares the name and column only (Prisma can't express WHERE).
--
-- CREATE INDEX CONCURRENTLY builds without blocking reads or writes (SHARE UPDATE
-- EXCLUSIVE lock); it waits for transactions already running on the table to finish.
-- The only statement in this file, with no BEGIN/COMMIT: Postgres refuses
-- CONCURRENTLY inside a transaction block, and a multi-statement file runs as one.
-- IF NOT EXISTS: a no-op where the index already exists. If a build fails it leaves an
-- INVALID index under this name; step 15 then stops the deploy (INDEX_STRATEGY.md, "Failed builds").

CREATE INDEX CONCURRENTLY IF NOT EXISTS "candidates_talent_pool_idx" ON "candidates" ("talent_profile_at" DESC) WHERE "status" = 'open' AND "talent_profile" IS NOT NULL;
