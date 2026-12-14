-- Data integrity diagnostics. READ-ONLY: every statement is a SELECT.
--
-- Run before deploying 20261214120000 / 20261214120100 to any database, and
-- whenever the validate migration stops. Each section lists the offending rows
-- (ids only, plus the value that breaks the rule). Fix rows by hand following
-- prisma/CONSTRAINTS.md. Nothing here, or in the migrations, deletes or merges
-- records automatically.
--
--   psql "$DATABASE_URL" -X -f prisma/diagnostics/data-integrity.sql
--
-- The read-only transaction makes the server refuse any write, should this file
-- ever be edited by mistake.

BEGIN READ ONLY;

-- ─── 0. Which constraints and unique indexes exist ─────────────────────────────
-- Expected: every row below. A missing unique index means the database drifted
-- from prisma/migrations; sections 2-4 then show whether duplicates crept in.
SELECT c.conrelid::regclass AS "table", c.conname AS "constraint", c.convalidated AS validated
FROM pg_constraint c
WHERE c.connamespace = 'public'::regnamespace AND c.contype = 'c'
ORDER BY 1, 2;

SELECT tablename AS "table", indexname AS "unique index"
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
    'users_email_key', 'candidates_email_key',
    'accounts_provider_provider_account_id_key', 'sessions_session_token_key',
    'cities_slug_key', 'job_categories_slug_key', 'job_types_slug_key', 'positions_slug_key',
    'job_category_translations_category_id_locale_key', 'job_type_translations_job_type_id_locale_key',
    'job_translations_job_id_locale_key', 'faq_translations_faq_id_locale_key',
    'campaign_translations_campaign_id_locale_key'
  )
ORDER BY 1, 2;

-- ─── 1. Emails that are not lower-case and trimmed ─────────────────────────────
-- Blocks users_email_normalized_check / candidates_email_normalized_check.
-- would_collide = true: lower-casing this row would clash with another row, so
-- it is a real duplicate person or login (section 2) and needs a manual merge.
SELECT 'users' AS "table", u.id, u.email, u.role,
       EXISTS (SELECT 1 FROM users o WHERE o.id <> u.id AND lower(btrim(o.email)) = lower(btrim(u.email))) AS would_collide
FROM users u
WHERE u.email <> lower(btrim(u.email));

SELECT 'candidates' AS "table", c.id, c.email, c.status,
       EXISTS (SELECT 1 FROM candidates o WHERE o.id <> c.id AND lower(btrim(o.email)) = lower(btrim(c.email))) AS would_collide
FROM candidates c
WHERE c.email <> lower(btrim(c.email));

-- ─── 2. Case-insensitive duplicate emails ──────────────────────────────────────
SELECT 'users' AS "table", lower(btrim(email)) AS normalized_email, count(*) AS rows, array_agg(id ORDER BY created_at) AS ids
FROM users GROUP BY 2 HAVING count(*) > 1;

SELECT 'candidates' AS "table", lower(btrim(email)) AS normalized_email, count(*) AS rows,
       array_agg(id ORDER BY created_at) AS ids,
       array_agg((SELECT count(*) FROM job_applications a WHERE a.candidate_id = c.id) ORDER BY created_at) AS applications_each
FROM candidates c GROUP BY 2 HAVING count(*) > 1;

-- ─── 3. Auth.js uniques (expected empty: unique indexes exist since 20261008120000) ─
SELECT provider, provider_account_id, count(*), array_agg(id) AS ids
FROM accounts GROUP BY 1, 2 HAVING count(*) > 1;

SELECT session_token, count(*), array_agg(id) AS ids
FROM sessions GROUP BY 1 HAVING count(*) > 1;

-- ─── 4. Slugs and translations (expected empty: unique indexes exist) ──────────
-- Exact duplicates are impossible while the unique indexes exist. The
-- case-insensitive check flags "Waiter" / "waiter" pairs, which the indexes allow.
SELECT 'cities' AS "table", lower(slug) AS slug, count(*), array_agg(id) AS ids FROM cities GROUP BY 2 HAVING count(*) > 1
UNION ALL SELECT 'job_categories', lower(slug), count(*), array_agg(id) FROM job_categories GROUP BY 2 HAVING count(*) > 1
UNION ALL SELECT 'job_types', lower(slug), count(*), array_agg(id) FROM job_types GROUP BY 2 HAVING count(*) > 1
UNION ALL SELECT 'positions', lower(slug), count(*), array_agg(id) FROM positions GROUP BY 2 HAVING count(*) > 1;

SELECT 'job_category_translations' AS "table", category_id::text AS parent_id, locale, count(*) FROM job_category_translations GROUP BY 2, 3 HAVING count(*) > 1
UNION ALL SELECT 'job_type_translations', job_type_id::text, locale, count(*) FROM job_type_translations GROUP BY 2, 3 HAVING count(*) > 1
UNION ALL SELECT 'job_translations', job_id::text, locale, count(*) FROM job_translations GROUP BY 2, 3 HAVING count(*) > 1
UNION ALL SELECT 'faq_translations', faq_id::text, locale, count(*) FROM faq_translations GROUP BY 2, 3 HAVING count(*) > 1
UNION ALL SELECT 'campaign_translations', campaign_id::text, locale, count(*) FROM campaign_translations GROUP BY 2, 3 HAVING count(*) > 1;

-- ─── 5. Job position counts (blocks jobs_positions_check) ──────────────────────
-- hired_rows: hired applications actually on file, to decide which number is right.
SELECT j.id, j.title, j.status, j.total_positions, j.filled_positions,
       (SELECT count(*) FROM job_applications a WHERE a.job_id = j.id AND a.status = 'hired') AS hired_rows
FROM jobs j
WHERE NOT (j.total_positions >= 1 AND j.filled_positions >= 0 AND j.filled_positions <= j.total_positions);

-- Not a constraint (a CHECK can't look at other rows), but worth knowing:
-- filled_positions out of step with the hired applications on file.
SELECT j.id, j.title, j.filled_positions, count(a.id) AS hired_rows
FROM jobs j LEFT JOIN job_applications a ON a.job_id = j.id AND a.status = 'hired'
GROUP BY j.id HAVING j.filled_positions <> count(a.id);

-- ─── 6. Statuses outside the workflow ──────────────────────────────────────────
SELECT 'jobs.status' AS "column", status AS value, count(*), array_agg(id::text) AS ids
FROM jobs WHERE status NOT IN ('draft', 'published', 'closed') GROUP BY 2
UNION ALL
SELECT 'job_applications.status', status, count(*), array_agg(id::text)
FROM job_applications
WHERE status NOT IN ('pending', 'under_review', 'shortlisted', 'submitted', 'interview', 'rejected', 'hired', 'cancelled')
GROUP BY 2
UNION ALL
SELECT 'job_applications.interview_status', interview_status, count(*), array_agg(id::text)
FROM job_applications
WHERE interview_status NOT IN ('not_scheduled', 'scheduled', 'completed', 'passed', 'failed', 'cancelled')
GROUP BY 2;

ROLLBACK;
