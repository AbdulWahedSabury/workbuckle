-- Structured salary, step 1 of 2: nullable columns next to the free-text salary.
--
-- jobs.salary (VARCHAR(120), e.g. "€1,400 – €1,650 / month + tips") stays the
-- text shown on the site and stays required. Nothing reads or writes the new
-- columns yet, and no existing string is parsed into them: a value like
-- "€14 – €17 / hour" or "+ tips" needs a person to decide what it means. They
-- are filled per job by hand or by the admin form once it supports them.
--
--   salary_min, salary_max  NUMERIC(12,2): amounts in major units (euros, not
--                           cents), with decimals for hourly rates.
--   salary_currency         ISO 4217 code, upper case (EUR). No default: a row
--                           is not assumed to be in euros until someone says so.
--   salary_period           hour | day | week | month | year
--
-- Adding nullable columns without a default only changes the catalog: no rewrite.
-- The CHECKs are NOT VALID (brief lock, no scan) and validated in step 2
-- (20261214140100). Every existing row is NULL, so validation cannot fail.
-- job_translations is unchanged: amounts don't depend on the language, and
-- translations keep their own salary display text.

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "jobs"
  ADD COLUMN "salary_min" NUMERIC(12, 2),
  ADD COLUMN "salary_max" NUMERIC(12, 2),
  ADD COLUMN "salary_currency" VARCHAR(3),
  ADD COLUMN "salary_period" VARCHAR(10);

-- Amounts are never negative, and the minimum is not above the maximum.
ALTER TABLE "jobs"
  ADD CONSTRAINT "jobs_salary_range_check"
  CHECK (
    ("salary_min" IS NULL OR "salary_min" >= 0)
    AND ("salary_max" IS NULL OR "salary_max" >= 0)
    AND ("salary_min" IS NULL OR "salary_max" IS NULL OR "salary_min" <= "salary_max")
  ) NOT VALID;

ALTER TABLE "jobs"
  ADD CONSTRAINT "jobs_salary_currency_check"
  CHECK ("salary_currency" ~ '^[A-Z]{3}$') NOT VALID;

ALTER TABLE "jobs"
  ADD CONSTRAINT "jobs_salary_period_check"
  CHECK ("salary_period" IN ('hour', 'day', 'week', 'month', 'year')) NOT VALID;

-- An amount means nothing without its currency and period.
ALTER TABLE "jobs"
  ADD CONSTRAINT "jobs_salary_amount_context_check"
  CHECK (
    ("salary_min" IS NULL AND "salary_max" IS NULL)
    OR ("salary_currency" IS NOT NULL AND "salary_period" IS NOT NULL)
  ) NOT VALID;

COMMIT;
