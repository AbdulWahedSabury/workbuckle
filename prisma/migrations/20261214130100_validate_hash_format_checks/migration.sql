-- Hash columns, step 2 of 2: validate the format CHECKs from 20261214130000
-- against the rows that already exist.
--
-- VALIDATE CONSTRAINT scans under a SHARE UPDATE EXCLUSIVE lock, which does not
-- block reads or writes. Nothing is changed or deleted here.
--
-- If any stored hash is truncated, padded, upper-case or otherwise not a full
-- SHA-256, the guard stops the migration and reports counts. A bad hash can't be
-- repaired from itself; it is rebuilt from the original source. To continue:
--   1. pnpm hashes:verify             (read-only; add --yes for production)
--   2. pnpm hashes:verify --apply     marks those rows for re-indexing
--      pnpm embeddings:backfill        rebuilds their hashes from the CV file / job text
--      cv_extractions rows: see prisma/CONSTRAINTS.md ("Hash columns").
--   3. npx prisma migrate resolve --rolled-back 20261214130100_validate_hash_format_checks
--   4. npx prisma migrate deploy
--
-- No explicit BEGIN/COMMIT, for the same reason as 20261214120100: the guard only
-- reads, each VALIDATE is a no-op when re-run, and a wrapping transaction would
-- hide the guard's message behind "current transaction is aborted".

DO $$
DECLARE
  problems TEXT := '';
  n BIGINT;
BEGIN
  SELECT count(*) INTO n FROM "candidates" WHERE "cv_hash" !~ '^[0-9a-f]{64}$';
  IF n > 0 THEN problems := problems || format(E'\n  candidates_cv_hash_format_check: %s rows', n); END IF;

  SELECT count(*) INTO n FROM "jobs" WHERE "embedding_hash" !~ '^[0-9a-f]{64}$';
  IF n > 0 THEN problems := problems || format(E'\n  jobs_embedding_hash_format_check: %s rows', n); END IF;

  SELECT count(*) INTO n FROM "cv_extractions" WHERE "file_hash" !~ '^[0-9a-f]{64}$';
  IF n > 0 THEN problems := problems || format(E'\n  cv_extractions_file_hash_format_check: %s rows', n); END IF;

  IF problems <> '' THEN
    RAISE EXCEPTION 'Migration stopped: existing rows hold malformed SHA-256 hashes:%', problems
      USING HINT = 'Nothing was changed. Run prisma/diagnostics/hash-columns.sql and follow "Hash columns" in prisma/CONSTRAINTS.md.';
  END IF;
END $$;

ALTER TABLE "candidates" VALIDATE CONSTRAINT "candidates_cv_hash_format_check";
ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_embedding_hash_format_check";
ALTER TABLE "cv_extractions" VALIDATE CONSTRAINT "cv_extractions_file_hash_format_check";
