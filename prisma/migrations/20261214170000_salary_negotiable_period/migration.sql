-- Structured salary, step 3: "negotiable" as a salary period, and the shape rules
-- the admin form and the backfill rely on. Follows 20261214140000 / 20261214140100.
--
-- jobs.salary (the free text) is untouched and still required. No row is changed
-- and no string is parsed. Every structured column is NULL on every existing row,
-- so none of the checks below can fail when 20261214170100 validates them.
--
--   salary_period  hour | day | week | month | year | negotiable
--                  'negotiable' is exactly 10 characters, the VARCHAR(10) limit.
--
-- After this, "the job has a structured salary" is simply salary_period IS NOT NULL:
--   - negotiable          no amounts (a figure belongs in the display text)
--   - any other period    at least one amount, plus a currency
--                         (the currency part is the existing amount_context check)
--   - no period           no amounts and no currency: the job still relies on its text
--
-- Locks: DROP/ADD CONSTRAINT takes a brief ACCESS EXCLUSIVE lock on jobs; NOT VALID
-- skips the scan, so it is held for milliseconds. lock_timeout stops the migration
-- rather than queueing behind a long transaction and blocking reads behind it.
-- One transaction, so the period check is never missing in between.

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "jobs" DROP CONSTRAINT "jobs_salary_period_check";

ALTER TABLE "jobs"
  ADD CONSTRAINT "jobs_salary_period_check"
  CHECK ("salary_period" IN ('hour', 'day', 'week', 'month', 'year', 'negotiable')) NOT VALID;

-- A negotiable salary has no amounts.
ALTER TABLE "jobs"
  ADD CONSTRAINT "jobs_salary_negotiable_check"
  CHECK (
    "salary_period" IS DISTINCT FROM 'negotiable'
    OR ("salary_min" IS NULL AND "salary_max" IS NULL)
  ) NOT VALID;

-- A paid period has an amount, and a currency only comes with a period.
-- Written as a CASE so no branch can evaluate to NULL: a CHECK that yields NULL
-- passes, so `"salary_period" = 'negotiable'` on a NULL period would let a
-- currency without a period through.
ALTER TABLE "jobs"
  ADD CONSTRAINT "jobs_salary_shape_check"
  CHECK (
    CASE
      WHEN "salary_period" IS NULL THEN "salary_currency" IS NULL
      WHEN "salary_period" = 'negotiable' THEN TRUE
      ELSE "salary_min" IS NOT NULL OR "salary_max" IS NOT NULL
    END
  ) NOT VALID;

COMMIT;
