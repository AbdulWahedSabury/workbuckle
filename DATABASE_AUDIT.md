# Workbuckle database and architecture audit

**Date:** 2026-12-14
**Branch:** `new_v` at `ebf8cb7`
**Scope:** analysis only. No file other than this report was changed. No migration, `db push` or write was run against any database.

## How this was verified

| Source | What was checked |
|---|---|
| `prisma/schema.prisma` | Read in full. |
| `prisma/migrations/*` | All 28 migrations read in full. |
| `workbuckle_local` (PostgreSQL 17.11, pgvector 0.8.7) | Live catalog read only: `pg_indexes`, `pg_constraint`, RLS flags, FK index coverage, `_prisma_migrations`. `prisma migrate diff --from-config-datasource --to-schema` returned an empty diff, so this database matches the schema. |
| `workbuckle_test` | Built only by `prisma migrate deploy`, so it shows what the migration history alone produces. |
| Production (Supabase) | **Not queried.** Compared against the table dump supplied with the task (columns and constraints only, no indexes) and the project memory notes. Appendix A has a read-only diagnostic script to run there before any fix is planned. |
| Code | Auth (`auth.ts`, `auth.config.ts`, `proxy.ts`, `lib/auth/*`, `lib/admin/auth.ts`, `scope.ts`, `application-access.ts`), the hiring workflow, public apply and match flows, the matching and embedding pipeline, the rate limiter, CV storage, every route handler, every raw SQL call and the admin and public list queries. |

**What was ruled out.** These items from the task list were checked and are **not** problems in the current repo:

- `users.email` is `UNIQUE` (`users_email_key`).
- `accounts (provider, provider_account_id)` is `UNIQUE`.
- `sessions.session_token` is `UNIQUE`.
- `jobs.client_id` is `NOT NULL`, has a `RESTRICT` foreign key and is indexed.
- `job_applications (candidate_id, job_id)` is `UNIQUE`.
- All five translation tables have `UNIQUE (parent_id, locale)`.
- **There are no missing foreign key indexes.** All 20 foreign keys have an index whose leading column is the FK column (verified against `pg_index`).
- There are no `$queryRawUnsafe`, `$executeRawUnsafe` or `Prisma.raw` calls in production code. All 14 raw SQL calls are tagged templates with bound parameters. The `Unsafe` variants appear only in tests, on constant table names.
- **`candidates.user_id` does not exist.** Candidates and users are separate identities. See M10.
- Hiring is concurrency-safe in code: conditional `updateMany` on status and capacity, all inside one transaction (`lib/admin/hiring.ts`).
- Panel authorization re-reads the role from the database on every request (`lib/admin/auth.ts:15`), so a JWT can't keep a revoked role alive.
- EMPLOYER scoping is applied on the server for jobs, applications, application CVs and interview and hire actions. Direct-id access to another client's application returns null and the page shows 404.

## Summary

| ID | Severity | Finding |
|---|---|---|
| H1 | High | The migration history doesn't create two `jobs` indexes that the schema and the local DB have. |
| H2 | High | Production has a migration and a column (`candidates.cover_letter`) that the repo doesn't know about. |
| H3 | High | Reassigning a job to another client moves its submitted candidates across tenants. |
| H4 | High | There is no vector index. Every match query is an exact full scan, including a public, unauthenticated one. |
| H5 | High | Candidate embeddings carry no model or version stamp, and are reused across files by hash. |
| H6 | High | Case-insensitive substring search on large tables has no supporting index (admin and public `/jobs`). |
| H7 | High | OFFSET pagination plus an exact `count()` on every list page. |
| H8 | High | Composite indexes are missing for the main list, filter and tenant-scope access paths. |
| H9 | High | List and detail queries fetch `cv_text`, `talent_profile` and large text columns that they don't need. |
| H10 | High | OpenAI calls run inside page requests in a loop (`indexPendingMatches`). |
| H11 | High | The dashboard runs 11 aggregates over `job_applications` on every load, one of them unbounded. |
| M1 | Medium | No CHECK constraints on any status or enum-like `varchar`. |
| M2 | Medium | No CHECK constraints on hiring capacity. |
| M3 | Medium | Cross-column invariants are enforced only in application code. |
| M4 | Medium | Salary is free text: it can't be filtered, sorted or compared. |
| M5 | Medium | Background indexing has no durable queue, and the backfill doesn't scale. |
| M6 | Medium | The connection pool runs on library defaults: no size, timeouts or statement timeout. |
| M7 | Medium | `cv_path` is unindexed but is looked up on every delete. |
| M8 | Medium | Duplicated PII: legacy contact columns on applications, and PII in notifications with no retention. |
| M9 | Medium | CV objects get a permanent public URL stored in `cv_url`. Bucket privacy is unverified. |
| M10 | Medium | Candidate identity is a self-asserted email with no link to a user account. |
| M11 | Medium | `prisma migrate dev` can't run, so migrations are hand-written without a drift check. |
| M12 | Medium | Error logs can print applicant PII. |
| L1 to L12 | Low | Email case handling, duplicate names, locale checks, ID types, hash checks, Auth.js tables, singleton row, fail-open limiter, a deletion race, comment drift, missing `isUuid` checks, notification access. |

There are **no Critical findings.** Nothing found lets an outside party read or change data today. The High items are either latent data-loss and tenant risks (H1 to H3), or problems that turn into outages at 100k to 1M rows (H4 to H11).

---

## High

### H1. The migration history doesn't match the schema: two `jobs` indexes exist only in pushed databases

- **Status (2026-12-14):** fixed by migrations `20261214150100` to `20261214150300`; `migrate diff` against a freshly deployed database reports no difference. See `prisma/INDEX_STRATEGY.md`.

- **Location:**
  - `prisma/schema.prisma:285-287` declares `@@index([status, createdAt(sort: Desc)])` and `@@index([updatedAt(sort: Desc)])`.
  - No migration creates `jobs_status_created_at_idx` or `jobs_updated_at_idx`.
  - `jobs_status_idx` (created in `20261008063034_job_fields/migration.sql:45`) is never dropped.
- **Evidence:**
  - `workbuckle_local` has the two new indexes and no `jobs_status_idx`, so it was built with `db push`.
  - `workbuckle_test`, built only by `migrate deploy`, has `jobs_status_idx` and neither new index.
  - The schema change came in with commit `f3ac071`, with no migration.
- **Why it matters:**
  - Production may lack the index that serves the public `/jobs` list (`WHERE status='published' ORDER BY created_at DESC`) and the admin jobs list.
  - The next `prisma migrate diff` or `migrate dev` will pick up the drift and generate a plain `CREATE INDEX` and `DROP INDEX` inside a normal migration. On a large `jobs` table that takes a write lock for the duration of the build.
- **Recommended fix:**
  1. Run Appendix A, query 2, on production to see which indexes exist.
  2. Add a reconciling migration that uses `CREATE INDEX CONCURRENTLY IF NOT EXISTS` for both indexes. One statement per migration file, with no `BEGIN`/`COMMIT`, because `CONCURRENTLY` can't run in a transaction block.
  3. Then, in a separate migration, `DROP INDEX CONCURRENTLY IF EXISTS "jobs_status_idx"`. It is a leftmost prefix of the new composite index, so it is redundant.
  4. If production already has them (pushed by hand), `IF NOT EXISTS` makes the migration a no-op there.
- **Data affected:** none. Index only.
- **Migration strategy:** additive, `CONCURRENTLY`, idempotent. Afterwards, check `pg_index.indisvalid` (Appendix A, query 3). A failed concurrent build leaves an invalid index that must be dropped and rebuilt.
- **Tests:**
  - After `migrate deploy` on an empty database, assert that `pg_indexes` matches what `migrate diff --from-config-datasource --to-schema` expects, so the diff is empty.
  - Add that diff as a CI step. See M11.

### H2. Production has a migration and a column the repo doesn't know about

- **Location:**
  - In production, `_prisma_migrations` contains `20261118120000_candidate_cover_letter`, and `public.candidates.cover_letter text` exists. Both come from the task's table dump and the project notes.
  - The repo has no such migration, and `Candidate` in `prisma/schema.prisma:345` has no `coverLetter` field.
- **Why it matters:**
  - Any schema diff against production (`migrate diff`, `db push`, or a future `migrate dev` pointed there) will propose `ALTER TABLE candidates DROP COLUMN cover_letter`. That silently destroys whatever another deployment has been writing there.
  - It also means some other codebase or machine is changing production. Every assumption in this report about the production schema needs confirming first.
- **Recommended fix:**
  1. Find the source of `20261118120000_candidate_cover_letter` and get its exact SQL from production: `SELECT migration_name, checksum, logs FROM _prisma_migrations` (Appendix A, query 1).
  2. Add the same folder name and SQL to `prisma/migrations/`, making it idempotent with `ADD COLUMN IF NOT EXISTS`, so environments built from the repo match production. The checksum must match what production recorded, or `migrate deploy` will warn that the migration was modified. If it can't be matched exactly, record it with `prisma migrate resolve --applied` on fresh databases instead.
  3. Add `coverLetter String? @map("cover_letter") @db.Text` to `Candidate`, or decide to drop the column after a data review. Do not drop it before then.
  4. Lock down who can deploy migrations to production.
- **Data affected:** yes, if anyone generates a migration from a diff. Run Appendix A, query 5 to count non-null `cover_letter` rows.
- **Migration strategy:** additive only. Never drop the column without a backup and sign-off.
- **Tests:** a CI check that runs `prisma migrate status` against a staging copy of production and fails on any migration that exists in the database but not in the repo.

### H3. Reassigning a job to another client moves its submitted candidates across tenants

- **Location:**
  - `lib/admin/actions/jobs.ts:157-167`: `updateJob` writes `data: result.data`.
  - `schemas/AdminSchemas.ts:223` includes `clientId`. Nothing compares the old and new client.
  - Tenant scope is derived, not stored: `lib/admin/scope.ts:33` is `{ job: { clientId }, submittedAt: { not: null } }`.
- **Why it matters:**
  - If an admin changes a job's client, every application already submitted to the old client immediately becomes visible to the new client's EMPLOYER users. That includes the candidate's name, email, phone, CV, screening notes, interview notes and the old employer's feedback.
  - At the same moment, the original client loses access to its own hiring history.
  - `application_events` keeps no record of the move.
  - This is a cross-tenant disclosure of personal data, triggered by an ordinary admin edit.
- **Recommended fix (pick one, and decide before implementing):**
  - **(a)** Refuse a `clientId` change on a job that has any submitted application. Show an error and suggest creating a new job instead. This is the smallest change and needs no schema change.
  - **(b)** Make `client_id` immutable once a job has applications. Enforce it in the action, and in the database with a `BEFORE UPDATE` trigger that raises when `NEW.client_id <> OLD.client_id AND EXISTS (SELECT 1 FROM job_applications WHERE job_id = OLD.id AND submitted_at IS NOT NULL)`.
  - **(c)** Longer term, denormalise `client_id` onto `job_applications`. That fixes ownership at submission time and also serves the tenant index in H8.
- **Data affected:** possibly already. Run Appendix A, query 8 to see whether any job's applications were submitted while the job belonged to a different client. This can only be inferred from `updated_at`, because client changes aren't logged.
- **Migration strategy:** (a) needs no migration. (b) needs one trigger migration. (c) is the expand-and-contract pattern: add a nullable column, backfill in batches, add `NOT NULL` via `CHECK ... NOT VALID` then `VALIDATE`, then switch reads.
- **Tests:**
  - An integration test: create two clients, a job with a submitted application, then try to move the job to the other client. Assert that it is refused and that the EMPLOYER of client B can't see the application.
  - A regression test that a job with no applications can still change client.

### H4. No vector index: every match query is an exact full scan, including a public one

- **Status (2026-12-14):** not done (HNSW changes results; needs the recall test). The `getMatchedCandidates` anti-join was rewritten to use indexes: 1,039 ms to 105 ms at 140k vectors. See `prisma/INDEX_STRATEGY.md`.

- **Location:**
  - `20261112160000_cv_job_matching/migration.sql:13-15` deliberately added no index.
  - There are four `ORDER BY embedding <=> ...` queries: `lib/matching/queries.ts:72-86`, `lib/matching/public-match.ts:124-131`, and `lib/talent-pool/match-talent.ts:62-71` (public, unauthenticated, 30 searches per hour per IP, with an exact `count(*)` before each page).
- **Why it matters:**
  - At 1M candidates × 384 dimensions (about 1.5 KB per vector, roughly 1.5 GB of vectors), each search reads every open candidate's vector and sorts it.
  - The public talent search also runs a full `count(*)` and uses `OFFSET`, so page N costs N × page size distance computations.
  - A handful of anonymous users could keep the database CPU saturated. The 30-per-hour limit is per IP and fails open (L8).
  - `getMatchedCandidates` (`lib/matching/queries.ts:81-84`) also runs a correlated `NOT EXISTS` against `job_applications` for each scanned candidate.
- **Recommended fix:**
  1. `CREATE INDEX CONCURRENTLY candidates_embedding_hnsw_idx ON candidates USING hnsw (embedding vector_cosine_ops) WHERE status = 'open';`
  2. The same on `jobs` (`WHERE status = 'published'`), when job volume justifies it.
  3. Filtered queries need pgvector 0.8+ iterative scans (`SET LOCAL hnsw.iterative_scan = relaxed_order`), or an HNSW scan can return fewer than `LIMIT` rows. Production's pgvector version is unverified (Appendix A, query 4).
  4. Replace the public search's `count(*)` and `OFFSET` with a capped result set, such as the top 200, then page in memory or by keyset on `(distance, id)`.
- **Data affected:** none. Index only.
- **Migration strategy:**
  - `CONCURRENTLY`, one statement per migration file, no `BEGIN`.
  - HNSW builds are memory and CPU heavy: raise `maintenance_work_mem` for the session and run off-peak.
  - Check `indisvalid` afterwards.
  - The partial `WHERE` must match the query predicate exactly, or the planner won't use the index.
- **Tests:**
  - Seed 50k synthetic vectors in a test database, then assert `EXPLAIN` uses the index and that the top 25 by HNSW overlap at least 90% with the top 25 by exact search (a recall test).
  - A test that `matchTalent` returns exactly one page size when enough rows exist, which catches HNSW under-fetch on filtered queries.

### H5. Candidate embeddings carry no model or version stamp, and are reused across files by hash

- **Location:**
  - `candidates` has `embedding` and `embedded_at` but no model column (`prisma/schema.prisma:369-371`).
  - Jobs do have one: `embedding_hash` includes the model (`lib/matching/indexing.ts:53-55`).
  - `EMBEDDING_MODEL` comes from the environment (`lib/matching/vector.ts:7`).
  - `findStoredCvVector` reuses any candidate's vector with the same `cv_hash` (`lib/matching/cv-vectors.ts:19-33`).
- **Why it matters:**
  - Change `OPENAI_EMBEDDING_MODEL` (or run two deployments with different values) and new jobs are embedded with model B, while candidates keep model A vectors.
  - Worse, a new upload of a known file reuses the stale model A vector by hash.
  - Cosine distance between vectors from different models is meaningless. Matches degrade silently with no error, and the only recovery is a full `--force` backfill: 1M OpenAI calls, run one after another (M5).
  - The schema comment says `text-embedding-3-small`, but the migration comment says `all-MiniLM-L6-v2`, which shows the model has already changed once (L11).
- **Recommended fix:**
  1. Add `candidates.embedding_model varchar(80)`.
  2. Make `findStoredCvVector` match on `(cv_hash, embedding_model)`.
  3. Make every similarity query filter `c.embedding_model = j.embedding_model` (and add `jobs.embedding_model`).
  4. Optionally move vectors to a side table, `cv_embeddings(file_hash, model, embedding)` with primary key `(file_hash, model)`. That deduplicates identical files, makes model migrations additive, and lets old and new models coexist during a re-embed.
- **Data affected:** no rewrite. A backfill sets `embedding_model` to the current model for rows where `embedding IS NOT NULL`, which is only correct if production has used one model throughout. Confirm that first (Appendix A, query 6).
- **Migration strategy:**
  - Add the nullable columns first. In PG 11+ that is instant, with no table rewrite.
  - Then backfill in batches of 5–10k rows by primary key.
  - Then deploy the code that writes and filters on them.
- **Tests:**
  - A unit test that `findStoredCvVector` ignores a vector stored under another model.
  - An integration test that a job and a candidate embedded under different model names never produce a similarity score.

### H6. Case-insensitive substring search has no supporting index

- **Status (2026-12-14):** done for `listPeople` (trigram GIN on the four candidate columns, 497 ms to 15 ms). Use plain `gin_trgm_ops` on the column, not `lower(col)`: Prisma sends `ILIKE`. Job title search and `listApplications` need a query change first. See `prisma/INDEX_STRATEGY.md`.

- **Location:**
  - `lib/admin/queries.ts:751-756`: `listApplications`, `contains` with `mode: 'insensitive'` on candidate first name, last name and email, plus job title, OR'd across two joins.
  - `lib/admin/queries.ts:894-898`: `listPeople`, the same columns plus `phone contains`.
  - `lib/jobs/public-jobs.ts:108-116`: public `/jobs` search on `jobs.title` and `job_translations.title`.
  - `lib/admin/queries.ts:619`: `listJobs` on title.
- **Why it matters:** `ILIKE '%q%'` can't use a B-tree index. Each search is a sequential scan of `candidates` and `job_applications` joined. The public one can be triggered without authentication.
- **Recommended fix:**
  1. Enable `pg_trgm`.
  2. Create `CREATE INDEX CONCURRENTLY ... USING gin (lower(col) gin_trgm_ops)` on `candidates(first_name)`, `(last_name)` and `(email)`, plus `jobs(title)` and `job_translations(title)`.
  3. Normalise `phone` to digits in a generated column and index that.
  4. Require at least 3 characters before searching, because trigram indexes don't help shorter terms.
  5. Longer term: a single `tsvector` search column per entity.
- **Data affected:** none.
- **Migration strategy:**
  - `CREATE EXTENSION IF NOT EXISTS pg_trgm` in its own migration. On Supabase, confirm it is allowed in the `extensions` schema.
  - Then one `CONCURRENTLY` index per migration file.
- **Tests:** an `EXPLAIN` assertion on a seeded 100k-row test table that each search uses a Bitmap Index Scan. Keep the existing search behaviour tests unchanged.

### H7. OFFSET pagination plus an exact `count()` on every list page

- **Location:**
  - `lib/admin/list-params.ts:165-177` (`fetchPage`) runs `skip` plus a full `count({ where })` on every request, and a second `findRows` when the page is past the end.
  - It is used by `listApplications`, `listPeople`, `listJobs` and `listPublishedJobsPage`.
  - `lib/talent-pool/public-talent.ts:52-58` does a count, then `skip`, one after the other.
- **Why it matters:** page N reads and discards (N−1) × page-size rows. An exact count over 1M filtered rows costs hundreds of milliseconds on every page load, even when the user never looks at the total.
- **Recommended fix:**
  - Keyset pagination on `(created_at DESC, id)` for the default sort.
  - Cap the count, for example "10,000+": `SELECT count(*) FROM (SELECT 1 FROM ... LIMIT 10001) t`.
  - Or use `pg_class.reltuples` for unfiltered totals.
  - Keep OFFSET for the small catalog tables.
- **Data affected:** none. This is a code change, plus the H8 indexes.
- **Migration strategy:** none.
- **Tests:**
  - Pagination tests: stable order across pages with ties on `created_at`, and no duplicates or gaps when rows are inserted between page loads.
  - The capped count displays correctly.

### H8. Composite indexes are missing for the main access paths

- **Status (2026-12-14):** measured at 1M rows. Added `candidates (status, created_at DESC)`, the talent pool partial index, and a partial busy-applications index instead of `(candidate_id, status)`. The others measured no gain yet. See `prisma/INDEX_STRATEGY.md`, "Considered and not added".

These are verified against the live index list. They are needed at the target scale:

| Index | Serves |
|---|---|
| `job_applications (status, created_at DESC)` | `listApplications` filtered by status, default sort (`queries.ts:748,768`). |
| `candidates (status, created_at DESC)` | `listPeople` (`queries.ts:888-909`). |
| `job_applications (candidate_id, status)` | The "busy" anti-join in matching and the people list (`matching/queries.ts:81-84`, `queries.ts:867-870`). Today only `(candidate_id, job_id)` exists. |
| `jobs (client_id, status)` and `jobs (client_id, updated_at DESC)` | EMPLOYER job list and status counts (`queries.ts:151,616,634`). |
| `job_applications (job_id, submitted_at, created_at DESC)` | EMPLOYER application list through `applicationScope`. It replaces the existing `(job_id, submitted_at)`. Alternative: H3 option (c) plus `(client_id, submitted_at, created_at DESC)`. |
| `candidates (talent_profile_at DESC) WHERE status='open' AND talent_profile IS NOT NULL` | Public talent pool (`public-talent.ts:23-26,56`). |
| `jobs (job_category_id, status, created_at DESC)` and `jobs (city_id, status, created_at DESC)` | Public `/jobs` filtered by category or city. These are Low until job volume grows. |

- **Why it matters:** each of these is a sort or filter that otherwise scans and sorts the whole table.
- **Data affected:** none.
- **Migration strategy:**
  - `CONCURRENTLY`, one index per migration file, no transaction.
  - Create the new indexes before dropping any they make redundant: `job_applications_status_idx` and `job_applications_job_id_submitted_at_idx`.
  - Drop only after `pg_stat_user_indexes.idx_scan` confirms they are unused.
- **Tests:** `EXPLAIN (FORMAT JSON)` assertions on seeded data for each listed query. Treat an existing-behaviour regression suite as the gate.

### H9. Queries fetch `cv_text`, `talent_profile` and large text columns they don't need

- **Location:**
  - `lib/admin/queries.ts:850-858,910`: `listPeople` uses `include`, so every candidate scalar comes back, including `cv_text` (whole CV) and `talent_profile` (JSON), on every list row.
  - `queries.ts:808-817` (`getApplication`) and `935-943` (`getPerson`) use `candidate: { include }`.
  - `listApplications` (`:771`) returns every Text column of the application.
  - `listJobs` (`:637`) returns the four job description columns.
- **Why it matters:**
  - At 25 rows a page with CVs of about 20 KB, each people-list page pulls roughly 500 KB of TOASTed text from the database, only to discard it.
  - It also loads raw CV text into the server process for EMPLOYER views, where it is never shown. This works against data minimisation.
- **Recommended fix:** switch to `select` with the exact fields each view renders. Types follow automatically through `Prisma.CandidateGetPayload<{ select: ... }>`.
- **Data affected:** none.
- **Migration strategy:** none.
- **Tests:** a type-level assertion that list row types don't contain `cvText` or `talentProfile`. Existing page tests must still pass.

### H10. OpenAI calls run inside page requests, in a loop

- **Location:**
  - `lib/matching/queries.ts:116-149` (`indexPendingMatches`, called on render by `getMatchedJobOptions`) indexes the person, then **every** un-embedded open job one at a time with `await indexJob`. Each call is a 20-second-timeout OpenAI request with one retry.
  - `getCandidateJobMatchPercent` (`:204-226`) does the same for one candidate and one job.
  - `getMatchedJobOptions` (`:181-192`) also returns every open job, with no `LIMIT`.
- **Why it matters:**
  - After a bulk import, or an OpenAI outage that leaves `embedded_at` null, opening one profile can trigger dozens of sequential 20 to 40 second calls. That holds a database connection and a server worker until the platform timeout.
  - It also hides indexing failures: the page "works" by doing the background job's work inline.
- **Recommended fix:**
  - Never call the model during render. Show "not indexed yet" and enqueue the work (M5).
  - Add `LIMIT` to the job options query.
- **Data affected:** none.
- **Migration strategy:** none.
- **Tests:** a test with the embedding client mocked to hang. Assert that the candidate page resolves within a fixed budget and shows the not-indexed state.

### H11. The dashboard runs 11 aggregates over `job_applications` on every load

- **Location:**
  - `lib/admin/queries.ts:88-118`: a `groupBy` on status, an **unbounded `findMany`** of every application in the last 14 days (bucketed by day in JavaScript), seven range `count`s, and `topJobs` ordered by `applications._count`.
  - `getAdminCounts` (`:29`) also runs an unfiltered `jobApplication.count()`.
- **Why it matters:** these are seven to eleven scans per dashboard view, and the 14-day `findMany` grows with traffic. Under EMPLOYER scope each one also joins through `jobs`.
- **Recommended fix:**
  - One SQL statement with `COUNT(*) FILTER (WHERE created_at >= ...)` for all ranges.
  - `date_trunc('day', created_at)` `GROUP BY` for the 14-day series.
  - Cache the result for 60 seconds per scope (`unstable_cache` or a small summary table).
- **Data affected:** none.
- **Migration strategy:** none. It benefits from the H8 `(status, created_at)` index.
- **Tests:** a unit test comparing the new aggregate's output to the current implementation on a fixed seed, for both ADMIN and EMPLOYER scope.

---

## Medium

### M1. No CHECK constraints on status columns

- **Location:**
  - `jobs.status`, `candidates.status`, `job_applications.status`, `job_applications.interview_status`, `application_events.field`, `from_value` and `to_value`.
  - All are `varchar(20)`, and the allowed values exist only in Zod (`schemas/AdminSchemas.ts`).
  - The live catalog has **zero** CHECK constraints (`pg_constraint` where `contype='c'` returns nothing).
- **Why it matters:**
  - Any raw SQL, script, Supabase dashboard edit or second codebase (see H2) can write `'Published'` or `'shortlist'`. The row then vanishes from every list, because each filter matches exact strings.
  - History showed this already happened: migrations `20261102090000` and `20261111130000` had to rewrite legacy values such as `'Review'` and `'Short list'`.
- **Recommended fix:** add `CHECK (status IN (...))` for each column. Postgres enums are an alternative, but `ALTER TYPE ... ADD VALUE` is awkward with Prisma, and CHECK constraints are simpler to evolve.
- **Data affected:** possibly. Run Appendix A, query 7 first. Any row outside the set must be fixed before validation.
- **Migration strategy:**
  1. `ALTER TABLE ... ADD CONSTRAINT ... CHECK (...) NOT VALID`. This is instant and enforces new writes only.
  2. Remediate any bad rows.
  3. In a later migration, `ALTER TABLE ... VALIDATE CONSTRAINT ...`, which takes only a `SHARE UPDATE EXCLUSIVE` lock and doesn't block reads or writes.
  4. Prisma can't express CHECK constraints, so they live in raw migration SQL only. Document that in the schema comments.
- **Tests:** an integration test that a raw `UPDATE` to an invalid status fails with `23514`, and that every value in each Zod enum is accepted, so the two lists can't drift apart.

### M2. No CHECK constraints on hiring capacity

- **Location:** `jobs.total_positions` and `jobs.filled_positions` (`prisma/schema.prisma:246-247`). Capacity is guarded in code (`lib/admin/hiring.ts:116-142`, `lib/admin/actions/jobs.ts:100-107,157-167`), but not in the database.
- **Why it matters:** nothing stops `total_positions = 0`, a negative value, or `filled_positions > total_positions` from a script or manual fix. The UI's remaining count would then go wrong or negative (clamped by `Math.max` in `lib/jobs/capacity.ts:12`, which hides the corruption).
- **Recommended fix:** `CHECK (total_positions >= 1)`, `CHECK (filled_positions >= 0)` and `CHECK (filled_positions <= total_positions)`.
- **Data affected:** check with Appendix A, query 7.
- **Migration strategy:** `NOT VALID`, then `VALIDATE`, as in M1.
- **Tests:**
  - Integration: lowering `total_positions` below `filled_positions` with raw SQL fails.
  - The existing hiring concurrency tests in `tests/integration/hiring-workflow.test.ts` must still pass.

### M3. Cross-column invariants are enforced only in code

Each of these holds today in code and should be backed by a constraint:

| Invariant | Proposed constraint |
|---|---|
| `job_applications.status = 'hired'` implies `hired_at` is set | `CHECK (status <> 'hired' OR hired_at IS NOT NULL)` |
| Statuses `submitted`, `interview` and `hired` imply `submitted_at` is set. EMPLOYER visibility depends on this. | `CHECK (status NOT IN ('submitted','interview','hired') OR submitted_at IS NOT NULL)` |
| `interview_status = 'scheduled'` implies `interview_at` is set (`AdminSchemas.ts:388`) | `CHECK (interview_status <> 'scheduled' OR interview_at IS NOT NULL)` |
| Only EMPLOYER users carry `client_id` (`AdminSchemas.ts:464-471`) | `CHECK (role = 'EMPLOYER' OR client_id IS NULL)`. EMPLOYER with a null `client_id` must stay allowed, because the FK is `ON DELETE SET NULL` and the code treats it as "sees nothing". |
| Each candidate has at most one hired application | `CREATE UNIQUE INDEX ... ON job_applications (candidate_id) WHERE status = 'hired'` |

- **Why it matters:** the second invariant is a correctness issue for tenant visibility. An application in `submitted` with a null `submitted_at` is silently hidden from the employer it was submitted to.
- **Data affected:** run Appendix A, query 7. The `20261111140000` backfill derived `submitted_at` heuristically, so old rows could violate it.
- **Migration strategy:** `NOT VALID`, then remediate, then `VALIDATE`. Build the partial unique index `CONCURRENTLY`.
- **Tests:** one integration test per constraint, a raw-SQL violation that must fail. Then the full hiring workflow suite.

### M4. Salary is free text

- **Location:** `jobs.salary varchar(120) NOT NULL` and `job_translations.salary varchar(120) DEFAULT ''` (`prisma/schema.prisma:237,298`). Zod only trims and caps the length (`AdminSchemas.ts:215,250`).
- **Why it matters:**
  - Salary can't be filtered ("over €1,500"), sorted or compared, and currency and period (monthly or hourly, gross or net) are not captured.
  - The translated copy can contradict the English one.
  - EU pay-transparency rules make structured salary ranges increasingly expected in job ads.
- **Recommended fix:**
  - Add `salary_min integer`, `salary_max integer` (minor units or whole euros, decided once), `salary_currency char(3) DEFAULT 'EUR'` and `salary_period varchar(10)` with a CHECK.
  - Add `CHECK (salary_min IS NULL OR salary_max IS NULL OR salary_min <= salary_max)`.
  - Keep the text column as the display override.
- **Data affected:** none if done additively. Parsing existing text into numbers is a best-effort backfill that a human must review.
- **Migration strategy:**
  1. Add nullable columns.
  2. Backfill a review sheet, never an automatic overwrite.
  3. Make the form write both.
  4. Add filters later.
- **Tests:** Zod and DB constraint tests for min ≤ max, and a test that the public job page falls back to the text when the structured fields are null.

### M5. Background indexing has no durable queue, and the backfill doesn't scale

- **Location:**
  - `lib/matching/indexing.ts:121-132` runs work in `after()` callbacks. If the process dies or OpenAI fails, the work is lost. The only signal is `embedded_at IS NULL`.
  - `scripts/backfill-embeddings.ts:44-56` loads all IDs at once, then indexes one at a time.
  - `indexCandidate` also calls `generateTalentProfile` (a chat completion) for every CV (`indexing.ts:105`).
- **Why it matters:**
  - At 1M CVs a forced re-embed (needed after any model change, see H5) is about 1M sequential embedding calls plus profile calls, with no resume point, concurrency control or per-row error record.
  - `embedded_at` also conflates "never tried", "failed" and "unreadable".
- **Recommended fix:**
  - Add an `indexing_jobs` table: entity, id, kind, attempts, last error code (never content), `next_run_at`.
  - Run a worker that uses `FOR UPDATE SKIP LOCKED` in batches, with bounded concurrency and exponential backoff.
  - Use the OpenAI batch embeddings input (an array of inputs per call) for backfills.
  - Add `candidates.index_status`, with a CHECK.
- **Data affected:** none. Additive.
- **Migration strategy:** create the new table (enable RLS on it, per `20261104120000_enable_rls`), then switch callers.
- **Tests:**
  - Worker tests: a retry after a simulated 500, then a dead letter after N attempts.
  - Two workers never process the same row (`SKIP LOCKED`).
  - The resume position survives a restart.

### M6. Connection pool runs on library defaults

- **Location:** `lib/prisma.ts:4-7` is `new PrismaPg({ connectionString: process.env.DATABASE_URL })`. There is no `max`, `idleTimeoutMillis`, `connectionTimeoutMillis` or `statement_timeout`. `prisma.config.ts:11` correctly uses `DIRECT_URL` for migrations.
- **Why it matters:**
  - `pg.Pool` defaults to 10 connections per server instance, with no statement timeout. On serverless or autoscaled hosting, instances × 10 can exhaust Supabase's pooler limits.
  - One runaway query, such as the scans in H4 to H6, can hold a connection indefinitely.
  - The pooler mode (transaction on 6543 or session on 5432) wasn't checked, because `.env` was deliberately not read.
- **Recommended fix:**
  - Set the pool explicitly: `max` sized to `pooler_limit / expected_instances`, `connectionTimeoutMillis: 5000`, `idleTimeoutMillis: 10000`.
  - Set a role-level `statement_timeout` (for example 15 s for the app role) and `idle_in_transaction_session_timeout`.
  - Confirm `DATABASE_URL` uses the transaction pooler and `DIRECT_URL` the direct or session connection.
- **Data affected:** none.
- **Migration strategy:** the role settings (`ALTER ROLE ... SET statement_timeout`) are a production change that needs explicit approval. They don't belong in a Prisma migration.
- **Tests:** a smoke test that a `pg_sleep(20)` query is cancelled with `57014` under the app role.

### M7. `cv_path` is unindexed but looked up on every delete

- **Status (2026-12-14):** fixed by `20261214150800` and `20261214150900`.

- **Location:** `lib/admin/cv-files.ts:13-15` (`removeCvsIfUnused`) filters `cvPath IN (...)` on `candidates` and on `job_applications`. It is called from `deletePerson`, `deleteApplication` and `deleteJob`. Neither table indexes `cv_path`.
- **Why it matters:** each delete costs two sequential scans. At 1M rows, a job delete with many applicants becomes slow and holds the request open.
- **Recommended fix:** `CREATE INDEX CONCURRENTLY ... ON candidates (cv_path) WHERE cv_path IS NOT NULL`, and the same on `job_applications`.
- **Data affected:** none.
- **Migration strategy:** `CONCURRENTLY`, one per migration file.
- **Tests:** `EXPLAIN` assertion, plus the existing delete tests.

### M8. Duplicated PII without a retention plan

- **Location:**
  - `job_applications.first_name`, `last_name`, `phone`, `email` and `linkedin_url` (`prisma/schema.prisma:443-450`) are legacy copies kept by `20261111130000`, with the comment "Drop once the merged candidate records are verified".
  - `admin_notifications.message` and `link` store candidate names, emails and phones (`lib/jobs/submit-application.ts:107-111,212-220`, `lib/matching/public-match.ts:246-256`) with no expiry. VIEWER users receive them through the notification stream.
- **Why it matters:**
  - Erasure requests (GDPR Art. 17) must find and remove every copy.
  - Notifications aren't linked to the candidate by foreign key, so deleting a person leaves their contact details in the notification log.
  - Production candidates were wiped on 2026-12-08, so the legacy columns there should now be empty. Verify with Appendix A, query 5.
- **Recommended fix:**
  1. Verify that the legacy columns are empty or redundant, then drop them in a two-step release: stop reading them in code, then drop the columns in a later migration.
  2. Stop putting email and phone in notification text. Link by id and render details from the live row.
  3. Add a retention sweep, for example deleting read notifications older than 90 days.
- **Data affected:** yes. Dropping the columns is destructive. Take a backup and get explicit sign-off first.
- **Migration strategy:** expand and contract. `DROP COLUMN` is metadata-only in Postgres (instant), but it is irreversible without the backup.
- **Tests:** a test that a person deletion leaves no row anywhere containing their email, using a full-text grep over the test database.

### M9. CV objects get a permanent public URL stored in `cv_url`

- **Location:**
  - `lib/cv-storage.ts:60` stores `getPublicUrl(path)` in `candidates.cv_url` and `job_applications.cv_url`.
  - Downloads correctly use 60-second signed URLs behind scope checks (`lib/cv-storage.ts:78`, and the CV route handlers under `app/(admin)/admin/(panel)/{candidates,people}/[id]/cv/route.ts`).
- **Why it matters:**
  - If the `cv-uploads` bucket is public, every `cv_url` in the database, and in any export or backup, opens a CV with no authentication, forever.
  - Paths are `YYYY/<uuidv4>.ext`, so they can't be guessed. But the URL itself is the credential.
  - Bucket privacy can't be confirmed from the repo. The code comment says the bucket "can stay private".
- **Recommended fix:**
  1. Confirm in Supabase that `cv-uploads` is private.
  2. Treat `cv_path` as the only reference.
  3. Make `cv_url` nullable on applications, stop writing it, and later drop it.
  4. `cvObjectPath` already derives the path from legacy URLs.
- **Data affected:** none for the bucket check. Dropping `cv_url` later is destructive and needs a backup and sign-off.
- **Migration strategy:** `ALTER COLUMN cv_url DROP NOT NULL` is instant. Backfill `cv_path` from `cv_url` where missing, then contract.
- **Tests:** a test that an unauthenticated `GET` on a stored `cv_url` returns 400 or 403. This is an E2E test against a staging bucket.

### M10. Candidate identity is a self-asserted email with no user link

- **Location:**
  - `candidates.email` is the only identity (`prisma/schema.prisma:350`). There is no `candidates.user_id`. Public forms find or create by typed email (`lib/jobs/submit-application.ts:233-242`, `lib/matching/public-match.ts:152-191`).
  - Mismatched details are flagged for the admin rather than overwriting the profile, which is good.
  - Job Matching still attaches a CV to an existing CV-less profile when the name and phone match (`public-match.ts:157-158,187-191`).
- **Why it matters:**
  - Anyone who knows a person's email, name and phone can attach a CV to that person's profile. That CV then feeds matching and the public anonymised talent pool.
  - There is no account a candidate can sign in to, verify, or use to exercise data rights.
  - If a candidate portal is planned, the current `users` table (panel roles only, `isPanelRole`) and `candidates` would need linking.
- **Recommended fix:**
  - **Now:** route the CV-attach case to admin review, like the mismatch case.
  - **When a candidate portal is built:** add `candidates.user_id uuid NULL UNIQUE REFERENCES users(id) ON DELETE SET NULL`, set only after email verification.
  - Never merge by email alone.
- **Data affected:** none. The column is additive.
- **Migration strategy:** nullable column, then a unique index built `CONCURRENTLY`.
- **Tests:** an integration test that Job Matching with a known email never changes an existing profile's CV without admin action.

### M11. `prisma migrate dev` can't run, so migrations are hand-written without a drift check

- **Location:** `20261104120000_enable_rls/migration.sql:6` runs `ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY`, which breaks the shadow database (per project notes). There is also no `shadowDatabaseUrl` in `prisma.config.ts`, so `migrate diff --from-migrations` refuses to run.
- **Why it matters:**
  - With no automated schema-to-migrations diff, schema changes can ship without a migration. H1 is exactly that.
  - New tables also need RLS added by hand, and one forgotten line exposes a table to Supabase's REST API.
- **Recommended fix:**
  - Configure `shadowDatabaseUrl` to a disposable local database.
  - Add CI steps:
    1. `migrate deploy` on an empty database.
    2. `migrate diff --from-config-datasource --to-schema --exit-code` must be empty.
    3. A query failing if any `public` table has `relrowsecurity = false`.
  - Never edit `20261104120000` (a checksum change triggers a reset prompt).
- **Data affected:** none.
- **Migration strategy:** none. This is CI and config only.
- **Tests:** the CI checks above.

### M12. Error logs can print applicant PII

- **Location:**
  - `lib/jobs/submit-application.ts:144`, `app/api/jobs/[id]/apply/route.ts:49` and `app/api/match/route.ts:55` log full error objects from the save path. A `PrismaClientValidationError` includes the whole `data` argument: name, email, phone, cover letter.
  - Lower risk: `lib/matching/embed.ts:44`, `lib/talent-pool/anonymize.ts:56,61` and `lib/cv-builder/ai-suggestions.ts:127` include up to 300 characters of OpenAI error bodies, or a JSON parse error over model output that came from CV text.
- **Why it matters:** this breaks the "never log CV contents or personal data" rule. Hosting logs are usually retained longer, and are less access-controlled, than the database.
- **Recommended fix:** log `error.name`, the Prisma `code` and a correlation id, never the error object. `lib/cv-builder/actions.ts:60` already does this.
- **Data affected:** possibly in existing log retention. Review and purge with the hosting provider if needed.
- **Migration strategy:** none.
- **Tests:** a unit test that forces a validation error in `saveApplication` with a spy on `console.error`. Assert that no argument contains the test email.

---

## Low

| ID | Finding | Location | Fix | Data affected | Migration | Test |
|---|---|---|---|---|---|---|
| L1 | Email case is normalised only in Zod. `users_email_key` and `candidates_email_key` are case-sensitive, so a raw insert or script can create `A@x.com` next to `a@x.com`. | `schemas/AdminSchemas.ts:405,454`, `auth.ts:12` | `CHECK (email = lower(btrim(email)))` on both tables. Simpler than `citext` and keeps the existing unique index. | Check Appendix A, query 7 | `NOT VALID`, then `VALIDATE` | Raw insert of a mixed-case email fails. |
| L2 | `positions.name` and `clients.name` aren't unique, so duplicate catalog rows are possible ("Waiter" twice splits the talent-pool filter). `cities.name` is correctly not unique. | `prisma/schema.prisma:186,316` | `UNIQUE (lower(name))` for positions. For clients, a warning in the UI is enough, because real companies can share names. | Appendix A, query 9 | Unique index `CONCURRENTLY` after merging duplicates | Duplicate position create returns a form error. |
| L3 | Locale is free `varchar(10)` with no CHECK. `job_category_translations` stores the default locale too, while the other four tables don't. | `prisma/schema.prisma:97,139,172,223,296` | `CHECK (locale IN ('en','el',...))` per table, matching `types/locale.ts`. Document the category exception. | Appendix A, query 9 | `NOT VALID`, then `VALIDATE` | A translation row with an unsupported locale fails. |
| L4 | Mixed ID types: `job_applications.id` and `application_events.application_id` are `text` (cuid), while every other domain key is `uuid`. | `prisma/schema.prisma:422,471` | **Don't migrate.** IDs are in URLs and notification links. Document it, and validate cuid format at boundaries. | n/a | none | n/a |
| L5 | `cv_hash`, `embedding_hash` and `cv_extractions.file_hash` are `char(64)` with no format CHECK. `cv_extractions` has no FK (by design, because the hash isn't unique on candidates). Cleanup is app-side only (`lib/talent-pool/extraction-cache.ts:31-38`), so a delete path that skips it leaves orphans. Non-unique `cv_hash` is correct, because two people can upload the same file. | `prisma/schema.prisma:379,391,275` | `CHECK (cv_hash ~ '^[0-9a-f]{64}$')` and the same on the others. Add a periodic orphan sweep. | Appendix A, query 10 | `NOT VALID`, then `VALIDATE` | Sweep removes only unreferenced rows. |
| L6 | Auth.js tables: JWT strategy (`auth.config.ts:15`) means `sessions` is unused. No OAuth provider is configured, so `accounts` is empty, but would store `refresh_token`, `access_token` and `id_token` in plaintext. `verification_tokens` has no primary key and no `expires` index. | `prisma/schema.prisma:37-75` | Before adding OAuth, encrypt tokens at rest or drop the columns that aren't needed. Add a PK `(identifier, token)` if magic links are ever used. | none | none now | n/a |
| L7 | `site_settings` is meant to be a singleton (`id` default 1), but nothing stops a second row. | `prisma/schema.prisma:489` | `CHECK (id = 1)` | none expected | `NOT VALID`, then `VALIDATE` | Insert with id 2 fails. |
| L8 | The rate limiter fails open on database errors, including for login. | `lib/rate-limit.ts:34-37` | Fail closed for `login-*` limiters only. Keep public forms fail-open. | none | none | Login is refused when `rate_limits` is unreachable. |
| L9 | Check-then-delete race in `deletePerson`: a hire landing between the read and the delete would cascade away the hired application, leaving `filled_positions` too high. `deleteJob` already uses the atomic form. | `lib/admin/actions/candidates.ts:252-266` | `deleteMany({ where: { id, applications: { none: { status: 'hired' } } } })`. Optionally add a DB trigger refusing deletion of hired applications. | none | none, or a trigger | Concurrent hire-and-delete test. |
| L10 | Malformed ids reach Prisma (P2023, then a 500) in `getApplication`, `getApplicationCv` and `requireApplicationManager`. | `lib/admin/queries.ts:792,834`, `lib/admin/application-access.ts:13` | Return null early on an invalid cuid. | none | none | A garbage id gives a 404, not a 500. |
| L11 | Comment drift: the migration says `all-MiniLM-L6-v2`, the schema says `text-embedding-3-small`. | `20261112160000_cv_job_matching/migration.sql:1`, `prisma/schema.prisma:269` | Fix the schema comment only. Never edit an applied migration. | none | none | n/a |
| L12 | VIEWER receives the notification stream, including candidate emails in links. Two route handlers also query Prisma inline, against project rules. | `app/api/admin/notifications/stream/route.ts:23-53`, `mark-read/route.ts:16`, `lib/auth/roles.ts:44` | Confirm VIEWER should see PII. Move the queries into `lib/admin/`. | none | none | Role matrix test for the stream. |

---

## Migration rules for every fix above

1. **Indexes on `jobs`, `candidates`, `job_applications` and `application_events`:**
   - Use `CREATE INDEX CONCURRENTLY IF NOT EXISTS`, **one statement per migration file**, with no `BEGIN`/`COMMIT`. Don't mix it with other DDL in the same file.
   - Check whether Prisma 7 wraps that file in a transaction, using a dry run on `workbuckle_test` before production.
   - Follow each with an `indisvalid` check (Appendix A, query 3).
2. **Constraints:** `ADD CONSTRAINT ... NOT VALID`, then remediate, then `VALIDATE CONSTRAINT` in a separate migration.
3. **Columns:** nullable `ADD COLUMN` first, then backfill in batches by primary key (5–10k rows, committed separately), then any `NOT NULL` via `CHECK (... IS NOT NULL) NOT VALID` and `VALIDATE`, then `SET NOT NULL`. PG 12+ uses the validated check and skips the scan.
4. **Every new table:** `ENABLE ROW LEVEL SECURITY` in the same migration.
5. **Never edit an applied migration.** Apply locally with `migrate deploy`, using the env-prefix workflow, because `migrate dev` can't run here.
6. **Production gate:** before any production migration, run Appendix A, take a backup, then get explicit go-ahead. Run `migrate status` (read-only) first because of the H2 drift.
7. **Destructive steps** (`DROP COLUMN` in M8 and M9, merging duplicates in L2): only after a verified backup and written sign-off.

## Suggested order

| Phase | Work |
|---|---|
| 0 | Run Appendix A on production and resolve H2 (it blocks everything else). |
| 1 | H3 option (a), M12 and L9: code-only fixes that close real risks. |
| 2 | H1 reconciling migration, then M11 CI checks, so drift can't recur. |
| 3 | M1 to M3 and L1, L5, L7 CHECK constraints (`NOT VALID`, then `VALIDATE`). |
| 4 | Scale work, in order: H9, H10, H11 (code), H8 and M7 (indexes), H6 (trigram), H7 (keyset), H4 (HNSW), H5 (model stamp), M5 (queue), M6 (pool). |
| 5 | Product and design decisions: M4 salary, M10 candidate accounts, M8 and M9 contract steps. |

---

## Appendix A: read-only diagnostic script for production

All queries are `SELECT`s. Run them in a read-only transaction: `BEGIN READ ONLY; ... ROLLBACK;`.

```sql
-- 1. Migration history vs repo (H2)
SELECT migration_name, finished_at, rolled_back_at, applied_steps_count
FROM _prisma_migrations ORDER BY started_at;

-- 2. Actual indexes on the large tables (H1, H8)
SELECT tablename, indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('jobs','candidates','job_applications','application_events')
ORDER BY 1, 2;

-- 3. Invalid indexes left by a failed CONCURRENTLY build
SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;

-- 4. Extensions, server version, RLS coverage (H4, H6, M11)
SELECT extname, extversion FROM pg_extension;
SELECT version();
SELECT relname FROM pg_class
WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity;

-- 5. Drifted and legacy columns (H2, M8)
SELECT count(*) FILTER (WHERE cover_letter IS NOT NULL) AS cover_letters FROM candidates;
SELECT count(*) FILTER (WHERE email IS NOT NULL OR phone IS NOT NULL OR first_name IS NOT NULL) AS legacy_pii
FROM job_applications;

-- 6. Embedding state (H5, M5)
SELECT count(*) AS total,
       count(*) FILTER (WHERE embedding IS NOT NULL) AS embedded,
       count(*) FILTER (WHERE embedded_at IS NULL AND cv_url IS NOT NULL) AS pending,
       min(embedded_at), max(embedded_at)
FROM candidates;
SELECT count(*), count(embedding_hash) FROM jobs;

-- 7. Invariant violations a CHECK would reject (M1, M2, M3, L1)
SELECT 'jobs.status' AS chk, count(*) FROM jobs WHERE status NOT IN ('draft','published','closed')
UNION ALL SELECT 'candidates.status', count(*) FROM candidates WHERE status NOT IN ('open','hired','inactive')
UNION ALL SELECT 'app.status', count(*) FROM job_applications
  WHERE status NOT IN ('pending','under_review','shortlisted','submitted','interview','rejected','hired','cancelled')
UNION ALL SELECT 'app.interview_status', count(*) FROM job_applications
  WHERE interview_status NOT IN ('not_scheduled','scheduled','completed','passed','failed','cancelled')
UNION ALL SELECT 'capacity', count(*) FROM jobs
  WHERE total_positions < 1 OR filled_positions < 0 OR filled_positions > total_positions
UNION ALL SELECT 'filled_vs_hired', count(*) FROM jobs j
  WHERE filled_positions <> (SELECT count(*) FROM job_applications a WHERE a.job_id = j.id AND a.status = 'hired')
UNION ALL SELECT 'hired_no_hired_at', count(*) FROM job_applications WHERE status = 'hired' AND hired_at IS NULL
UNION ALL SELECT 'employer_stage_no_submitted_at', count(*) FROM job_applications
  WHERE status IN ('submitted','interview','hired') AND submitted_at IS NULL
UNION ALL SELECT 'scheduled_no_time', count(*) FROM job_applications
  WHERE interview_status = 'scheduled' AND interview_at IS NULL
UNION ALL SELECT 'non_employer_with_client', count(*) FROM users WHERE role <> 'EMPLOYER' AND client_id IS NOT NULL
UNION ALL SELECT 'multi_hire_candidate', count(*) FROM (
  SELECT candidate_id FROM job_applications WHERE status = 'hired' GROUP BY 1 HAVING count(*) > 1) x
UNION ALL SELECT 'user_email_case', count(*) FROM users WHERE email <> lower(btrim(email))
UNION ALL SELECT 'candidate_email_case', count(*) FROM candidates WHERE email <> lower(btrim(email));

-- 8. Jobs edited after their first submission (possible client reassignment, H3)
SELECT j.id, j.client_id, j.updated_at, min(a.submitted_at) AS first_submitted
FROM jobs j JOIN job_applications a ON a.job_id = j.id AND a.submitted_at IS NOT NULL
GROUP BY j.id HAVING j.updated_at > min(a.submitted_at);

-- 9. Duplicate catalog names and unexpected locales (L2, L3)
SELECT lower(name), count(*) FROM positions GROUP BY 1 HAVING count(*) > 1;
SELECT lower(name), count(*) FROM clients GROUP BY 1 HAVING count(*) > 1;
SELECT 'job', locale, count(*) FROM job_translations GROUP BY 2
UNION ALL SELECT 'category', locale, count(*) FROM job_category_translations GROUP BY 2;

-- 10. Orphaned cached extractions and malformed hashes (L5)
SELECT count(*) FROM cv_extractions e
WHERE NOT EXISTS (SELECT 1 FROM candidates c WHERE c.cv_hash = e.file_hash);
SELECT count(*) FROM candidates WHERE cv_hash IS NOT NULL AND cv_hash !~ '^[0-9a-f]{64}$';
```

Query 8 only gives a lead, not proof. A job edited for any reason after its first submission will appear. Each hit needs a manual look.

## Appendix B: remaining work and open questions

- **Production wasn't inspected.** H1, H2 and every "Data affected" line depend on Appendix A. Running it needs your go-ahead, because it targets the Supabase URL.
- **The source of the production-only `cover_letter` migration** (H2) is unknown.
- **CV bucket privacy** (M9) has to be confirmed in the Supabase dashboard.
- **Design decisions needed** before implementation: H3 option (a), (b) or (c); whether VIEWER should see candidate PII in notifications (L12); whether EMPLOYERs should see `screening_notes` and act on hires (allowed today, scoped correctly); salary model (M4); candidate accounts (M10).
- **Not covered:** Supabase Storage policies, backup and PITR settings, and the CV Builder module beyond its rate limits and logging.
