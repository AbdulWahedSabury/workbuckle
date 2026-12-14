-- Hash columns, step 1 of 2: CHAR(64) -> VARCHAR(64), plus a format CHECK added NOT VALID.
--
-- Columns: candidates.cv_hash, jobs.embedding_hash, cv_extractions.file_hash (the
-- primary key). Each holds a lower-case hex SHA-256 (lib/hashes.ts), always 64
-- characters. CHAR(64) blank-pads shorter values and ignores trailing blanks when
-- comparing, so a truncated hash would look valid. It also stops a `char = text`
-- comparison from using the index. VARCHAR(64) stores exactly what was written.
--
-- Data: the only change to values is that CHAR padding is dropped (bpchar to
-- varchar strips trailing blanks). A full 64-character hash is unchanged. Nothing
-- is truncated, filled in or deleted. The primary key cv_extractions_pkey and the
-- index candidates_cv_hash_idx keep their names and are rebuilt. No foreign keys
-- reference these columns.
--
-- Locking: the type change rewrites each table and its indexes under an ACCESS
-- EXCLUSIVE lock (reads and writes wait). That takes milliseconds at today's
-- size. The guard below refuses to run when a table has more than 100,000 rows;
-- use the expand/contract procedure in prisma/CONSTRAINTS.md ("Hash columns")
-- instead.
--
-- The CHECKs are NOT VALID: enforced on every new write, existing rows checked in
-- step 2 (20261214130100), which stops with a count instead of changing anything.

-- Size guard, before BEGIN: it only reads, and outside a transaction its message
-- reaches Prisma's output instead of "current transaction is aborted".
DO $$
DECLARE
  max_rows CONSTANT BIGINT := 100000;
  tbl TEXT;
  n BIGINT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['candidates', 'jobs', 'cv_extractions'] LOOP
    EXECUTE format('SELECT count(*) FROM (SELECT 1 FROM %I LIMIT %s) s', tbl, max_rows + 1) INTO n;
    IF n > max_rows THEN
      RAISE EXCEPTION 'Migration stopped: % has more than % rows, too many to rewrite under a table lock.', tbl, max_rows
        USING HINT = 'Nothing was changed. Follow "Hash columns" in prisma/CONSTRAINTS.md.';
    END IF;
  END LOOP;
END $$;

BEGIN;

-- Give up instead of queueing: a waiting ACCESS EXCLUSIVE request blocks every
-- other query on the table while it waits.
SET LOCAL lock_timeout = '5s';
-- An upper bound on how long the rewrite may hold the lock.
SET LOCAL statement_timeout = '60s';

ALTER TABLE "candidates" ALTER COLUMN "cv_hash" SET DATA TYPE VARCHAR(64);
ALTER TABLE "jobs" ALTER COLUMN "embedding_hash" SET DATA TYPE VARCHAR(64);
ALTER TABLE "cv_extractions" ALTER COLUMN "file_hash" SET DATA TYPE VARCHAR(64);

ALTER TABLE "candidates"
  ADD CONSTRAINT "candidates_cv_hash_format_check"
  CHECK ("cv_hash" ~ '^[0-9a-f]{64}$') NOT VALID;

ALTER TABLE "jobs"
  ADD CONSTRAINT "jobs_embedding_hash_format_check"
  CHECK ("embedding_hash" ~ '^[0-9a-f]{64}$') NOT VALID;

ALTER TABLE "cv_extractions"
  ADD CONSTRAINT "cv_extractions_file_hash_format_check"
  CHECK ("file_hash" ~ '^[0-9a-f]{64}$') NOT VALID;

COMMIT;
