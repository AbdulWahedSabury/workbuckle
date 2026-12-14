-- Hash columns and salary: diagnostics. READ-ONLY: every statement is a SELECT.
--
-- Run before deploying 20261214130000 / 20261214130100 to any database, and
-- whenever the validate migration stops:
--
--   psql "$DATABASE_URL" -X -f prisma/diagnostics/hash-columns.sql
--
-- Prints ids and hash lengths, never CV text. Fixes: scripts/verify-hashes.ts and
-- "Hash columns" in prisma/CONSTRAINTS.md. Nothing here changes or deletes rows.

BEGIN READ ONLY;

-- ─── 0. Actual column types ────────────────────────────────────────────────────
-- Expected before the migration: character(64). After: character varying(64).
-- character(1) or "character" with no length means the database drifted from
-- prisma/migrations (a bare CHAR is CHAR(1) in Postgres); every stored hash is
-- then one character long and must be rebuilt from its source (section 1-3).
SELECT c.relname AS "table", a.attname AS "column", format_type(a.atttypid, a.atttypmod) AS "type"
FROM pg_attribute a
JOIN pg_class c ON c.oid = a.attrelid
WHERE c.relnamespace = 'public'::regnamespace
  AND (c.relname, a.attname) IN (('candidates', 'cv_hash'), ('jobs', 'embedding_hash'), ('cv_extractions', 'file_hash'),
                                 ('jobs', 'salary'), ('jobs', 'salary_min'), ('jobs', 'salary_max'),
                                 ('jobs', 'salary_currency'), ('jobs', 'salary_period'))
  AND NOT a.attisdropped
ORDER BY 1, 2;

SELECT conrelid::regclass AS "table", conname AS "constraint", convalidated AS validated
FROM pg_constraint
WHERE connamespace = 'public'::regnamespace AND (conname LIKE '%hash_format_check' OR conname LIKE 'jobs_salary_%')
ORDER BY 1, 2;

-- ─── 1. Summary per column ─────────────────────────────────────────────────────
-- The ::text cast drops CHAR padding, so a short value is counted as malformed
-- instead of looking like 64 characters.
SELECT 'candidates.cv_hash' AS "column",
       count(cv_hash) AS stored,
       count(*) FILTER (WHERE cv_hash::text !~ '^[0-9a-f]{64}$') AS malformed,
       count(*) FILTER (WHERE length(cv_hash::text) < 64) AS shorter_than_64
FROM candidates
UNION ALL
SELECT 'jobs.embedding_hash', count(embedding_hash),
       count(*) FILTER (WHERE embedding_hash::text !~ '^[0-9a-f]{64}$'),
       count(*) FILTER (WHERE length(embedding_hash::text) < 64)
FROM jobs
UNION ALL
SELECT 'cv_extractions.file_hash', count(file_hash),
       count(*) FILTER (WHERE file_hash::text !~ '^[0-9a-f]{64}$'),
       count(*) FILTER (WHERE length(file_hash::text) < 64)
FROM cv_extractions;

-- ─── 2. Candidates and jobs with a malformed hash ──────────────────────────────
-- Fixed by `pnpm hashes:verify --apply` then `pnpm embeddings:backfill`, which
-- rebuild the hash from the CV file / job text. has_file = false: there is no
-- file to rebuild from, so cv_hash just becomes NULL.
SELECT 'candidate' AS kind, id, length(cv_hash::text) AS hash_length, (cv_url IS NOT NULL) AS has_file
FROM candidates
WHERE cv_hash IS NOT NULL AND cv_hash::text !~ '^[0-9a-f]{64}$'
UNION ALL
SELECT 'job', id, length(embedding_hash::text), true
FROM jobs
WHERE embedding_hash IS NOT NULL AND embedding_hash::text !~ '^[0-9a-f]{64}$'
ORDER BY 1, 2;

-- ─── 3. cv_extractions rows no lookup can reach ────────────────────────────────
-- malformed: the key can't equal any file's SHA-256. orphan: no candidate has
-- this file any more. Both are cache entries; the profile is regenerated from the
-- CV on demand. Remove by hand after review (prisma/CONSTRAINTS.md).
SELECT e.file_hash, length(e.file_hash::text) AS hash_length,
       (e.file_hash::text !~ '^[0-9a-f]{64}$') AS malformed,
       NOT EXISTS (SELECT 1 FROM candidates c WHERE c.cv_hash = e.file_hash) AS orphan,
       e.version, e.created_at
FROM cv_extractions e
WHERE e.file_hash::text !~ '^[0-9a-f]{64}$'
   OR NOT EXISTS (SELECT 1 FROM candidates c WHERE c.cv_hash = e.file_hash)
ORDER BY e.created_at;

-- ─── 4. Free-text salaries, for the move to structured fields ──────────────────
-- Not parsed anywhere. Lists every distinct string with its job count so a person
-- can decide amounts, currency and period, especially for hourly rates and extras
-- such as "+ tips". Section 0 shows whether the structured columns exist yet.
SELECT salary, count(*) AS jobs
FROM jobs
GROUP BY salary
ORDER BY count(*) DESC, salary;

COMMIT;
