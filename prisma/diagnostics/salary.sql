-- Structured salary: diagnostics. READ-ONLY: every statement is a SELECT.
--
-- Run before deploying 20261214170000 / 20261214170100 to any database, if the
-- validate migration stops, and while the backfill is in progress:
--
--   psql "$DATABASE_URL" -X -f prisma/diagnostics/salary.sql
--
-- The fix for anything listed here is a person's decision, made through the admin
-- job form or `npm run salary:backfill` (prisma/CONSTRAINTS.md, "Structured salary").

BEGIN READ ONLY;

-- ─── 0. Columns and constraints ───────────────────────────────────────────────
SELECT a.attname AS "column", format_type(a.atttypid, a.atttypmod) AS "type", NOT a.attnotnull AS nullable
FROM pg_attribute a
WHERE a.attrelid = 'public.jobs'::regclass AND a.attname LIKE 'salary%' AND NOT a.attisdropped
ORDER BY 1;

SELECT conname AS "constraint", convalidated AS validated, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.jobs'::regclass AND conname LIKE 'jobs\_salary\_%'
ORDER BY 1;

-- ─── 1. Progress ──────────────────────────────────────────────────────────────
-- period NULL = still relies on the legacy text.
SELECT coalesce(salary_period, '(text only)') AS period, salary_currency AS currency, status, count(*) AS jobs
FROM jobs
GROUP BY 1, 2, 3
ORDER BY 1, 2, 3;

-- ─── 2. Rows the salary CHECKs would refuse ──────────────────────────────────
-- Expected: no rows. Any row here makes 20261214170100 (or 20261214140100) fail.
SELECT id, salary_min, salary_max, salary_currency, salary_period
FROM jobs
WHERE salary_min < 0 OR salary_max < 0 OR salary_min > salary_max
   OR salary_currency !~ '^[A-Z]{3}$'
   OR salary_period NOT IN ('hour', 'day', 'week', 'month', 'year', 'negotiable')
   OR ((salary_min IS NOT NULL OR salary_max IS NOT NULL) AND (salary_currency IS NULL OR salary_period IS NULL))
   OR (salary_period = 'negotiable' AND (salary_min IS NOT NULL OR salary_max IS NOT NULL))
   OR NOT CASE
            WHEN salary_period IS NULL THEN salary_currency IS NULL
            WHEN salary_period = 'negotiable' THEN TRUE
            ELSE salary_min IS NOT NULL OR salary_max IS NOT NULL
          END
ORDER BY id;

-- ─── 3. Worklist: legacy strings without a structured salary ─────────────────
SELECT salary, count(*) AS jobs, count(*) FILTER (WHERE status = 'published') AS published
FROM jobs
WHERE salary_period IS NULL
GROUP BY salary
ORDER BY jobs DESC, salary;

-- ─── 4. Text still shown instead of the structured salary ─────────────────────
-- Structured jobs whose legacy text isn't blank: the site shows the text. Before
-- jobs.salary can go, move extras (e.g. "+ tips") to Benefits and blank the text.
SELECT id, salary, salary_min, salary_max, salary_currency, salary_period
FROM jobs
WHERE salary_period IS NOT NULL AND salary <> ''
ORDER BY id;

SELECT locale, count(*) AS translations_with_salary_text
FROM job_translations
WHERE salary <> ''
GROUP BY locale
ORDER BY locale;

COMMIT;
