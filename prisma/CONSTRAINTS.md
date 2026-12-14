# Database constraints Prisma can't represent

Prisma's schema language has no syntax for `CHECK` constraints. The constraints below exist only in SQL migrations. Prisma neither creates nor removes them, and `prisma migrate diff` does not report them.

Field comments in `schema.prisma` point here.

## Partial indexes

Prisma can't express a partial index's `WHERE` either. `candidates_talent_pool_idx` and `job_applications_busy_candidate_idx` are declared in `schema.prisma` by column and name only, and created with their `WHERE` in SQL. `prisma/INDEX_STRATEGY.md` explains each index and how the predicates must match the code.

## Check constraints

| Constraint | Table | Rule | Added | Mirrors |
|---|---|---|---|---|
| `users_email_normalized_check` | `users` | `email = lower(btrim(email))` | `20261214120000` | Zod `.trim().toLowerCase()` in `userCreateSchema` and `userUpdateSchema`; `scripts/create-admin.ts` |
| `candidates_email_normalized_check` | `candidates` | `email = lower(btrim(email))` | `20261214120000` | Zod in `candidateSchema` and `applicationSchema` |
| `jobs_status_check` | `jobs` | `status IN ('draft','published','closed')` | `20261214120000` | `JOB_STATUSES` |
| `jobs_positions_check` | `jobs` | `total_positions >= 1 AND filled_positions >= 0 AND filled_positions <= total_positions` | `20261214120000` | `jobSchema.totalPositions`, `lib/admin/hiring.ts` |
| `job_applications_status_check` | `job_applications` | `status IN ('pending','under_review','shortlisted','submitted','interview','rejected','hired','cancelled')` | `20261214120000` | `APPLICATION_STATUSES` |
| `job_applications_interview_status_check` | `job_applications` | `interview_status IN ('not_scheduled','scheduled','completed','passed','failed','cancelled')` | `20261214120000` | `INTERVIEW_STATUSES` |

| `candidates_cv_hash_format_check` | `candidates` | `cv_hash ~ '^[0-9a-f]{64}$'` | `20261214130000` | `isSha256Hex` in `lib/hashes.ts` |
| `jobs_embedding_hash_format_check` | `jobs` | `embedding_hash ~ '^[0-9a-f]{64}$'` | `20261214130000` | `isSha256Hex` |
| `cv_extractions_file_hash_format_check` | `cv_extractions` | `file_hash ~ '^[0-9a-f]{64}$'` | `20261214130000` | `isSha256Hex` |
| `jobs_salary_range_check` | `jobs` | `salary_min` and `salary_max` are 0 or more, and `salary_min <= salary_max` | `20261214140000` | `checkStructuredSalary` in `schemas/AdminSchemas.ts` |
| `jobs_salary_currency_check` | `jobs` | `salary_currency ~ '^[A-Z]{3}$'` (ISO 4217) | `20261214140000` | `SALARY_CURRENCIES` (`constants/salary.ts`), a subset |
| `jobs_salary_period_check` | `jobs` | `salary_period IN ('hour','day','week','month','year','negotiable')` | `20261214140000`, replaced by `20261214170000` | `SALARY_PERIODS` |
| `jobs_salary_amount_context_check` | `jobs` | an amount requires both `salary_currency` and `salary_period` | `20261214140000` | `checkStructuredSalary` |
| `jobs_salary_negotiable_check` | `jobs` | `salary_period = 'negotiable'` has no `salary_min` or `salary_max` | `20261214170000` | `checkStructuredSalary` |
| `jobs_salary_shape_check` | `jobs` | no period: no currency either; a paid period: at least one amount | `20261214170000` | `checkStructuredSalary`, `normalizeStructuredSalary` |
| `ai_matching_results_overall_score_check` | `ai_matching_results` | `overall_score BETWEEN 0 AND 100` | `20261214210000` | `isValidScore` in `lib/ai-matching/scoring.ts` |
| `ai_matching_results_skill_score_check` | `ai_matching_results` | `skill_score BETWEEN 0 AND 100` | `20261214210000` | `isValidScore` |
| `ai_matching_results_experience_score_check` | `ai_matching_results` | `experience_score BETWEEN 0 AND 100` | `20261214210000` | `isValidScore` |
| `ai_matching_results_semantic_score_check` | `ai_matching_results` | `semantic_score BETWEEN 0 AND 100` | `20261214210000` | `isValidScore` |
| `ai_matching_results_explanation_object_check` | `ai_matching_results` | `jsonb_typeof(explanation) = 'object'` | `20261214210000` | `scoreCandidateJob` explanation |
| `ai_matching_work_entity_type_check` | `ai_matching_work` | `entity_type IN ('candidate','job')` | `20261214210000` | worker queue |

The first six are added `NOT VALID`, which enforces them on new writes only. `20261214120100` then validates them against existing rows. The hash checks are validated the same way by `20261214130100`, and the salary checks by `20261214140100` and `20261214170100`. A CHECK passes on NULL, so every hash and salary field stays optional.

## Uniqueness: what enforces what

| Rule | Enforced by |
|---|---|
| One login per email, case-insensitive | `users_email_key` (unique) plus `users_email_normalized_check`. Every stored email is lower-case, so the plain unique index is case-insensitive in effect. |
| One candidate per email, case-insensitive | `candidates_email_key` plus `candidates_email_normalized_check`. |
| One candidate profile per user, and one user per candidate | `candidates_user_id_key` on the nullable `candidates.user_id`. Guests have NULL, and any number of NULLs is allowed. `candidates_user_id_fkey` is `ON DELETE RESTRICT`, so a user who has a profile can't be deleted. |
| One account per provider identity | `accounts_provider_provider_account_id_key` (`@@unique([provider, providerAccountId])`) |
| One AI match per candidate, job, and scoring version | `ai_matching_results_candidate_job_model_key` (`@@unique([candidateId, jobId, modelVersion])`) |
| One queued match event per entity and scoring version | `ai_matching_work_entity_model_key` (`@@unique([entityType, entityId, modelVersion])`) |
| Unique session tokens | `sessions_session_token_key` (`@unique`) |
| Unique slugs | `cities_slug_key`, `job_categories_slug_key`, `job_types_slug_key`, `positions_slug_key` (`@unique`) |
| One translation per entity and locale | `*_<parent>_id_locale_key` on all five translation tables (`@@unique([parentId, locale])`) |

A CHECK was chosen over a unique index on `lower(email)` or a `citext` column for three reasons:

1. The existing `@unique` stays a real Prisma unique. `findUnique({ where: { email } })` and `upsert` keep working.
2. A unique-violation race still surfaces as Prisma `P2002`, which the app already handles (`isUniqueViolation`).
3. No extension or column type change is needed.

The rule is that callers must pass lower-case emails, which every write path already does through Zod.

## Changing an allowed value

Statuses are listed in two places, which must change together:

1. The constant in `schemas/AdminSchemas.ts`.
2. A new migration that drops and re-adds the constraint:

   ```sql
   BEGIN;
   SET LOCAL lock_timeout = '5s';
   ALTER TABLE "job_applications" DROP CONSTRAINT "job_applications_status_check";
   ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_status_check"
     CHECK ("status" IN (...new list...)) NOT VALID;
   COMMIT;
   -- then, in a separate migration:
   ALTER TABLE "job_applications" VALIDATE CONSTRAINT "job_applications_status_check";
   ```

   Adding a value needs only the drop and re-add. Removing a value needs a data migration first, for rows that still use it.

`tests/integration/data-integrity.test.ts` checks that every Zod value is accepted by the database, so a constant changed without a migration fails the test suite.

## When the validate migration stops

`20261214120100` refuses to validate while any existing row breaks a rule. It changes nothing and reports a count for each constraint. The step 1 constraints stay in force for new writes.

1. **Find the rows.** Run `psql "$DATABASE_URL" -X -f prisma/diagnostics/data-integrity.sql`. It is read-only.
2. **Fix each one by hand.** Take a backup before any `UPDATE` on production. Never delete or merge automatically.
   - **Email not normalised, `would_collide = false`:** lower-case it, for example `UPDATE users SET email = lower(btrim(email)) WHERE id = '<id>';`.
   - **Email not normalised, `would_collide = true`:** this is a duplicate login or person.
     - **Users:** decide which login to keep, and move any `application_events.actor_id` history to it if needed. Remove the other only with the owner's sign-off.
     - **Candidates:** move the applications and positions of one row onto the other, checking for the same job twice (`job_applications_candidate_id_job_id_key`) first. Then remove the empty row only with sign-off.
   - **Position counts:** compare `filled_positions` with `hired_rows` in diagnostics section 5. Set `filled_positions` to the true number of hires, and `total_positions` to at least that, and at least 1.
   - **Unknown status:** map it to the nearest workflow value. Earlier migrations did the same: `'Review'` became `'under_review'` and `'Short list'` became `'shortlisted'`. Do not add a new status unless the workflow in `schemas/AdminSchemas.ts` supports it.
3. **Mark the stopped migration rolled back,** then deploy again:

   ```sh
   npx prisma migrate resolve --rolled-back 20261214120100_validate_data_integrity_checks
   npx prisma migrate deploy
   ```

## Hash columns

`candidates.cv_hash`, `cv_extractions.file_hash` (primary key) and `jobs.embedding_hash` hold a lower-case hex SHA-256: always 64 characters, made only by `lib/hashes.ts`. They are `VARCHAR(64)` since `20261214130000`; before that they were `CHAR(64)`.

- **Why not CHAR.** `CHAR(n)` pads a short value with blanks and ignores trailing blanks when comparing, so a truncated hash looks like a full one. A bare `CHAR` with no length is `CHAR(1)` in Postgres. Comparing a `CHAR` column with a `text` parameter casts the column and can't use its index.
- **What each hash is made from**, and so the only thing that may replace it:
  - `cv_hash` and `file_hash`: the bytes of the CV file in storage (`cvFileHash`).
  - `embedding_hash`: the embedding model name, a newline, then the job's English text (`embeddingSourceHash`). It records what the stored vector was made from, so it is never recomputed in place. A wrong one is cleared, and re-embedding sets a new one.
- **Never** pad, trim, re-case or otherwise derive a hash from a stored value, and never fill one in from another row.

### When the validate migration stops (or diagnostics show malformed hashes)

1. **Find them.** Run `psql "$DATABASE_URL" -X -f prisma/diagnostics/hash-columns.sql`. It is read-only, and section 0 also shows the real column types.
2. **Check against the sources.** Run `pnpm hashes:verify`. It is read-only; add `--yes` for a database that isn't on this machine, and `--scope=all` to re-hash every CV file and job, not only malformed ones.
3. **Candidates and jobs.** Run `pnpm hashes:verify --apply`, then `pnpm embeddings:backfill`.
   - `--apply` sets each wrong hash and its `embedded_at` to NULL, only if the row hasn't changed since it was checked. The stored vector stays in use until re-indexing.
   - The backfill then rebuilds the hash, text and vector from the original CV file or job text. It costs one OpenAI embedding call per row.
   - A candidate whose CV file no longer exists keeps `cv_hash = NULL`.
4. **`cv_extractions`** (diagnostics section 3). These rows are a cache: a malformed key can't match any file, and an orphan belongs to a file no one has any more. After review, and with a backup on production, delete them by key, for example `DELETE FROM cv_extractions WHERE file_hash = '<value>';`. The profile is generated again from the CV when it is next needed.
5. **Deploy again.**

   ```sh
   npx prisma migrate resolve --rolled-back 20261214130100_validate_hash_format_checks
   npx prisma migrate deploy
   ```

### Tables over 100,000 rows: expand and contract

`20261214130000` changes the type in place, which rewrites the table under an ACCESS EXCLUSIVE lock. It refuses to run above 100,000 rows in any of the three tables. For a table that large, mark that migration applied (`prisma migrate resolve --applied 20261214130000_hash_columns_varchar`) and do this instead, one table at a time:

1. `ALTER TABLE t ADD COLUMN h_new VARCHAR(64);` This only changes the catalog.
2. Add a trigger that copies `h` into `h_new` on every INSERT and UPDATE.
3. Backfill in batches of about 5,000 rows by primary key: `UPDATE t SET h_new = h::text WHERE id > $last AND id <= $next AND h IS NOT NULL;`. The `::text` cast drops CHAR padding.
4. `CREATE INDEX CONCURRENTLY` on `h_new`, as its own migration with no other statement, because CONCURRENTLY can't run inside a transaction. For `cv_extractions`, use `CREATE UNIQUE INDEX CONCURRENTLY`.
5. In one short transaction, with `lock_timeout` set:
   - drop the trigger;
   - drop `h`, rename `h_new` to `h`, and rename the index;
   - add the format CHECK `NOT VALID`.

   For `cv_extractions`, also drop the old primary key, then `ADD CONSTRAINT cv_extractions_pkey PRIMARY KEY USING INDEX <new unique index>`.
6. Validate the CHECK as in `20261214130100`.

## Structured salary

`jobs.salary` (free text) is the legacy field. It is kept, still `NOT NULL`, and nothing parses it. Four nullable columns hold the structured salary:

| Column | Type | Meaning |
|---|---|---|
| `salary_min`, `salary_max` | `NUMERIC(12,2)` | Amounts in major units (euros, not cents). Decimals allow hourly rates. Either may be blank: "from", "up to". |
| `salary_currency` | `VARCHAR(3)` | ISO 4217, upper case. No default: a job is not assumed to pay in euros. |
| `salary_period` | `VARCHAR(10)` | `hour`, `day`, `week`, `month`, `year` or `negotiable`. **`salary_period IS NOT NULL` means the job has a structured salary.** |

### How the app uses them (from 20261214170000)

- **Admin form.** A new job must have a structured salary (`newJobSchema`). An existing job can still be saved with only its text (`jobSchema`), so the transition never blocks routine edits. The salary text is optional once a structured salary is set.
- **Display.** `salaryDisplay` in `lib/jobs/salary.ts`: the salary text as written when it isn't blank (translation first, then English), else the structured salary formatted for the locale ("€1,400 – €1,650 / month", "1.400 € – 1.650 € / μήνα", "Negotiable"). Existing jobs therefore read exactly as before.
- **Public filters.** `?period=`, `?min_pay=`, `?currency=` on `/jobs` and `GET /api/jobs` (`lib/jobs/jobs-params.ts`). They match only jobs with a structured salary. `min_pay` compares the job's maximum, or its minimum when it has no maximum, in one currency (EUR by default), and only with a paid period.
- **API.** Every job in `GET /api/jobs` and `GET /api/jobs/:id` keeps `salary` (display text) and gains `salaryRange`: `{ min, max, currency, period }` as plain numbers, or `null` for text-only jobs. Additive: existing consumers are unaffected.
- **Before passing a `Job` to a Client Component, convert `salaryMin` and `salaryMax` to a number or string.** Prisma returns `Decimal` objects, which can't cross the server-to-client boundary (`toPublicSalary` does this).

### Backfill

**Never parse the existing strings automatically.** Values such as `€14 – €17 / hour` or `€1,250 – €1,500 / month + tips` need a person to confirm the amounts, the period, whether the pay is gross or net, and what to do with extras.

1. `npm run salary:backfill -- export salaries.csv` (read-only) lists every job without a structured salary. For a plain `€1,400 – €1,650 / month` it fills `suggested_*` columns; anything else (`+ tips`, `$`, `1.400`, two currencies) gets a note instead.
2. A person fills `salary_min`, `salary_max`, `salary_currency`, `salary_period` per row (copying a suggestion is a decision, not a default). Rows left blank are skipped.
3. `npm run salary:backfill -- apply salaries.csv` validates every row with the admin form's rules and reports what would happen. Nothing is written.
4. `... apply salaries.csv --commit` writes all rows in one transaction (a remote database also needs `--yes`). A row is skipped, never overwritten, when the job already has a structured salary or its text changed since the export.
5. `npm run salary:backfill -- verify` (read-only) prints progress and the blockers below; exit code 1 while any remain. `prisma/diagnostics/salary.sql` shows the same in SQL.

### Removing `jobs.salary` (not done; do not start before every gate passes in production)

Data gates (`verify` must report none):

- every job has `salary_period IS NOT NULL`;
- all six `jobs_salary_*` checks exist and are validated;
- no structured job still has salary text (extras moved to Benefits, text blanked), and no translation has salary text.

Then, as separate releases: stop reading `salary` / `job_translations.salary` in `lib/jobs/public-jobs.ts`, `lib/jobs/salary.ts`, the admin form and table; make `salary_period` `NOT NULL` (add `CHECK (salary_period IS NOT NULL) NOT VALID`, validate, then `SET NOT NULL`); keep `salary` in `GET /api/jobs` as the formatted text so external consumers don't break; only then drop `jobs.salary` and `job_translations.salary` in a migration of their own, after a backup.

## Skills taxonomy (`20261214180000_skills_taxonomy`)

Created with the tables, so they are valid from the start (no `NOT VALID` step: the tables were empty). Services: `lib/skills/`.

| Constraint | Table | Rule | Mirrors |
|---|---|---|---|
| `skills_name_check` | `skills` | `btrim(name) <> ''` | `skillSchema.name` |
| `skills_normalized_name_check` | `skills` | `normalized_name = lower(btrim(normalized_name))`, not blank | `normalizeSkillName` in `lib/skills/normalize.ts` |
| `skills_category_check` | `skills` | `category IN ('technical','soft','tool','language','certification','other')` | `SKILL_CATEGORIES` in `schemas/SkillSchemas.ts` |
| `skill_aliases_normalized_check` | `skill_aliases` | `normalized_alias = lower(btrim(normalized_alias))`, not blank | `normalizeSkillName` |
| `skill_translations_name_check` | `skill_translations` | `btrim(name) <> ''` | `skillTranslationSchema.name` |
| `skill_translations_normalized_name_check` | `skill_translations` | `normalized_name = lower(btrim(normalized_name))`, not blank | `normalizeSkillName` |
| `candidate_skills_proficiency_check` | `candidate_skills` | `proficiency IN ('beginner','intermediate','advanced','expert')` (NULL allowed) | `SKILL_PROFICIENCIES` |
| `candidate_skills_years_experience_check` | `candidate_skills` | `0 <= years_experience <= 60` (NULL allowed) | `candidateSkillSchema.yearsExperience` |
| `candidate_skills_source_check` | `candidate_skills` | `source IN ('admin','cv_confirmed')` | `CANDIDATE_SKILL_SOURCES` |
| `job_skills_importance_check` | `job_skills` | `importance BETWEEN 1 AND 5` | `jobSkillSchema.importance` |

There is deliberately no `'cv'` source: a skill read from a CV is only a suggestion (`suggestSkillsFromTalentProfile`) until a person confirms it.

Uniqueness and delete behaviour:

| Rule | Enforced by |
|---|---|
| One skill per spelling, any case or spacing | `skills_normalized_name_key`. The service also refuses a name that is an existing alias. |
| One meaning per alias | `skill_aliases_normalized_alias_key` (across all skills). An alias equal to another skill's name is refused by the service only (two tables; a race needs two admins typing the same new term at once). |
| One label per skill per locale; one skill per label per locale | `skill_translations_skill_id_locale_key`, `skill_translations_normalized_name_locale_key` |
| One row per person per skill, per job per skill | primary keys `candidate_skills_pkey (candidate_id, skill_id)`, `job_skills_pkey (job_id, skill_id)` |
| Unique slugs | `skills_slug_key` |
| Deleting a person or job removes their skills | `ON DELETE CASCADE` on `candidate_id`, `job_id` |
| A skill in use can't be deleted | `ON DELETE RESTRICT` on `skill_id` in both link tables. Retire a duplicate with `mergeSkills` (`lib/skills/merge.ts`), which moves the links and keeps the old name as an alias. |
| Aliases and translations go with their skill | `ON DELETE CASCADE` |
