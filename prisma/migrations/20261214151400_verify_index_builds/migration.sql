-- Index strategy (prisma/INDEX_STRATEGY.md), step 15 of 15: verify the builds.
--
-- A CREATE INDEX CONCURRENTLY that fails (deadlock, a cancelled session, lock timeout)
-- leaves an INVALID index behind. Postgres keeps updating it on every write but the
-- planner never uses it, and IF NOT EXISTS in steps 2 to 14 would silently skip it on
-- a retry. This guard stops the deploy instead, naming the indexes that are missing or
-- invalid. Read-only: nothing is created, changed or deleted here.
--
-- To recover (INDEX_STRATEGY.md, "Failed builds"):
--   1. DROP INDEX CONCURRENTLY IF EXISTS "<name>";   -- each one listed
--   2. npx prisma migrate resolve --rolled-back <the step that creates it>
--      (and every later step, which then also re-run: all are idempotent)
--   3. npx prisma migrate deploy

DO $$
DECLARE
  expected TEXT[] := ARRAY[
    'jobs_status_created_at_idx',
    'jobs_updated_at_idx',
    'candidates_status_created_at_idx',
    'candidates_talent_pool_idx',
    'job_applications_busy_candidate_idx',
    'candidates_cv_path_idx',
    'job_applications_cv_path_idx',
    'candidates_first_name_trgm_idx',
    'candidates_last_name_trgm_idx',
    'candidates_email_trgm_idx',
    'candidates_phone_trgm_idx'
  ];
  problems TEXT;
BEGIN
  SELECT string_agg(
           format(E'\n  %s: %s', e.name, CASE WHEN i.indexrelid IS NULL THEN 'missing' ELSE 'INVALID (failed concurrent build)' END),
           '' ORDER BY e.name)
    INTO problems
    FROM unnest(expected) AS e(name)
    LEFT JOIN pg_class c ON c.relname = e.name AND c.relnamespace = 'public'::regnamespace
    LEFT JOIN pg_index i ON i.indexrelid = c.oid
   WHERE i.indexrelid IS NULL OR NOT i.indisvalid OR NOT i.indisready;

  IF problems IS NOT NULL THEN
    RAISE EXCEPTION 'Index builds incomplete:%', problems
      USING HINT = 'See prisma/INDEX_STRATEGY.md, "Failed builds". Nothing was changed by this check.';
  END IF;
END
$$;
