-- Index strategy (prisma/INDEX_STRATEGY.md), step 1 of 15: enable pg_trgm
--
-- Trigram operator classes for the candidate search indexes (steps 11 to 14). Supabase
-- ships pg_trgm; created like vector in 20261112160000 (no explicit schema).
--
-- Its own file, ahead of the CONCURRENTLY steps that each have to be alone in theirs.
-- IF NOT EXISTS: a no-op where pg_trgm is already installed.

CREATE EXTENSION IF NOT EXISTS pg_trgm;
