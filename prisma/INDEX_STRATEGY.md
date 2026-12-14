# Index strategy

What indexes the database has, why each one exists, what was measured, and how to roll the changes out safely. Migrations `20261214150000` to `20261214151400` implement it. `DATABASE_AUDIT.md` has the wider audit; findings H1, H4, H6, H8 and M7 are covered or advanced here.

## Summary

- **Foreign keys were already covered.** All 20 foreign keys, including every one on the priority list, already have an index whose leading columns are the key. A test now keeps it that way (`tests/integration/indexes.test.ts`).
- **Production may be missing the main jobs index.** `schema.prisma` declares `jobs (status, created_at DESC)` and `jobs (updated_at DESC)`, but no migration ever created them (audit H1). Databases built by `migrate deploy` have neither, and still have the old `jobs_status_idx`. Production was built that way. Steps 2 to 4 reconcile this. `prisma migrate diff` now reports no difference.
- **The two slowest paths were query shape, not missing indexes.**
  - Prisma's `_count` include compiles to a join against a `GROUP BY` over the whole child table, run before `LIMIT`. The talent pool aggregated all 1.5M applications to label 20 rows.
  - An `OR` inside one `NOT EXISTS` stopped the vector match query using any index.
  - Both are now rewritten. They return the same rows, and tests check it.
- **11 indexes added, 2 superseded ones dropped.** Each is justified by an `EXPLAIN (ANALYZE, BUFFERS)` on a 1M-candidate dataset. Indexes that measured no gain were left out (see "Considered and not added").

| Path (1M candidates, 1.5M applications) | Before | After |
|---|---|---|
| Admin talent pool list (`listPeople`) | 1,164 ms | 152 ms |
| Admin talent pool search | 497 ms | 15 ms |
| Talent pool filtered by position | 301 ms | 29 ms |
| Matched candidates for a job (vector) | 1,039 ms | 105 ms |
| Public talent pool page | 134 ms | 10 ms |
| Admin jobs list | 204 ms | 10 ms |
| Admin jobs list, sorted by status | 255 ms | 57 ms |
| Public `/jobs` first page | 27 ms | 7 ms |
| CV clean-up on delete (`removeCvsIfUnused`) | 30 to 37 ms per table | under 1 ms |
| Admin applications search | 5,549 ms | 3,001 ms (see Remaining work) |

Times are one warm run of the real `lib/` function, through Prisma, end to end. The 152 ms left on the talent pool is its exact `count(*)` (audit H7). The page query itself is under 3 ms.

## How this was measured

- **Data.** A disposable local database (`workbuckle_perf_test`) built by `migrate deploy` from this repo, so it has the same indexes as production. It was then filled with synthetic data:

  | Table | Rows | Notes |
  |---|---|---|
  | `jobs` | 200,000 | 70% closed, 10% draft, 20% published |
  | `candidates` | 1,000,000 | 85% open; 140,000 with a CV vector and a talent profile |
  | `job_applications` | 1,500,000 | skewed toward rejected and cancelled |
  | `application_events` | 3,000,000 | |
  | `candidate_positions` | 333,000 | |

- **Queries.** The real query functions in `lib/admin/queries.ts`, `lib/jobs/public-jobs.ts`, `lib/matching/queries.ts` and `lib/talent-pool/` were called through the integration-test mocks for auth. `auto_explain` (`log_analyze`, `log_buffers`) logged the exact SQL Prisma sent, with plans. No query was guessed from the source.
- **Index comparisons.** Each index was compared with its plan in the same transaction with the index dropped and then rolled back, so both sides ran on the same data.
- **Deploy under load.** The migrations were deployed onto the 1M-row tables while a script updated `candidates` and `job_applications` continuously. 2,772 writes ran during the 18 s deploy: p50 0.7 ms, p99 3.3 ms, max 14 ms. Nothing was blocked.

Two Prisma 7 behaviours drive the design:

1. **Relation filters become `LEFT JOIN`s, not subqueries.** An `OR` across a relation and a column, or across two relations, can't use a `BitmapOr` of indexes.
2. **`_count` in an `include` becomes `LEFT JOIN (SELECT fk, COUNT(*) ... GROUP BY fk)` over the whole child table.** It is computed before the outer `LIMIT`.

## Index inventory

Tables are listed by expected size. "Serves" names the query that needs the index. Indexes not listed are primary keys and the unique constraints Prisma requires.

### `jobs`

| Index | Status | Serves |
|---|---|---|
| `jobs_status_created_at_idx` (status, created_at DESC) | **Added (reconciled)** | Public `/jobs` list and its count: `WHERE status = 'published' ORDER BY created_at DESC`. With the city, category or type filters the planner walks this and checks each row, which measured 2 to 7 ms. Also serves every status-only filter and `groupBy status` as a leftmost prefix. |
| `jobs_updated_at_idx` (updated_at DESC) | **Added (reconciled)** | Admin jobs list default order, sitemap. |
| `jobs_status_idx` (status) | **Dropped** | Leftmost prefix of `jobs_status_created_at_idx`. |
| `jobs_client_id_idx` | Kept | FK (`ON DELETE RESTRICT` check), EMPLOYER scope `WHERE client_id = ...`, `applicationScope` join. |
| `jobs_city_id_idx`, `jobs_type_id_idx`, `jobs_job_category_id_idx`, `jobs_campaign_id_idx`, `jobs_position_id_idx` | Kept | FKs: the restrict check when a city, type, category or position is deleted, the `_count` of jobs on catalog lists, and the public filters' `EXISTS` per option. |

### `candidates`

| Index | Status | Serves |
|---|---|---|
| `candidates_status_created_at_idx` (status, created_at DESC) | **Added** | Admin talent pool list: `WHERE status = ... ORDER BY created_at DESC LIMIT 20`. Without it Postgres anti-joined and sorted all 283k open candidates (128 ms in SQL); with it the page is an ordered index walk (6 ms). Also serves `groupBy status` and `status = 'open'` as a leftmost prefix. |
| `candidates_status_idx` (status) | **Dropped** | Leftmost prefix of the above. |
| `candidates_talent_pool_idx` (talent_profile_at DESC) **WHERE status = 'open' AND talent_profile IS NOT NULL** | **Added, partial** | Public talent pool page and count. It holds only the rows that page can show: 3 MB against 31 MB for a full index. The page went from 32 ms to 0.3 ms and the count from 33 ms to 12 ms. |
| `candidates_first_name_trgm_idx`, `_last_name_`, `_email_`, `_phone_` (GIN, `gin_trgm_ops`) | **Added** | Admin talent pool search: `first_name ILIKE '%q%' OR last_name ILIKE ... OR email ILIKE ... OR phone LIKE ...`. All four columns are on one table, so Postgres combines the four indexes in a `BitmapOr`: 192 ms to 12 ms in SQL. Each column needs its own index for that. |
| `candidates_cv_path_idx` (cv_path) | **Added** | `removeCvsIfUnused`: `cv_path IN (...)` on every person, application and job delete (audit M7). Was a sequential scan. |
| `candidates_email_key` (unique) | Kept | One person per email; exact lookups in the apply and Job Matching flows. |
| `candidates_user_id_key` (unique, user_id) | Added later, by `20261214160100` | At most one candidate profile per user, lookup by user, and the `ON DELETE RESTRICT` check when a user is deleted. |
| `candidates_cv_hash_idx` | Kept | CV vector reuse (`findStoredCvVector`) and the extraction cache clean-up. |

### `job_applications`

| Index | Status | Serves |
|---|---|---|
| `job_applications_busy_candidate_idx` (candidate_id) **WHERE status IN ('pending','under_review','shortlisted','submitted','interview','hired')** | **Added, partial** | The "has a job in progress or is hired" anti-join: talent pool list and counts (`IN_POOL`), `getMatchedCandidates`, and `cancelOtherApplications` in hiring. The probe becomes index-only. The talent pool count went from 338 ms to 152 ms. It holds only active rows: 17 MB against roughly 45 MB for a full `(candidate_id, status)` index. |
| `job_applications_cv_path_idx` (cv_path) | **Added** | `removeCvsIfUnused`, as on candidates. |
| `job_applications_candidate_id_job_id_key` (unique) | Kept | One application per person per job; serves FK `candidate_id`, lookups by candidate, and "already applied for this job". |
| `job_applications_job_id_status_idx` | Kept | FK `job_id`. The jobs list per-status counts (`groupBy jobId, status` for the page, index-only). `deleteJob`'s "no hired application" check. |
| `job_applications_job_id_submitted_at_idx` | Kept | EMPLOYER scope: `job_id IN (client's jobs) AND submitted_at IS NOT NULL`. |
| `job_applications_status_idx` | Kept | Dashboard `groupBy status` (index-only), status tab counts. |
| `job_applications_created_at_idx` | Kept | Default applications list order (walked backward), dashboard period counts. |

### Other tables

| Index | Serves |
|---|---|
| `application_events_application_id_created_at_idx` | FK, and the history on the application page in date order. |
| `application_events_actor_id_idx` | FK (`ON DELETE SET NULL` when a user is deleted). |
| `users_client_id_idx` | FK (`ON DELETE SET NULL` when a client is deleted). Users are a small table. |
| `*_translations (<parent>_id, locale)` unique, on all five translation tables | FK and the per-locale lookup (`translations: { where: { locale } }`), both served by the leading parent id. |
| `candidate_positions` primary key (candidate_id, position_id) plus `(position_id)` | Both FKs, and the talent pool position filter. |

## Partial indexes and Prisma

Prisma 7.10 has no syntax for a partial index's `WHERE`. The two partial indexes are declared in `schema.prisma` by column and `map:` name only, with a comment, and created with their `WHERE` in SQL. `prisma migrate diff --from-config-datasource --to-schema` reports **no difference** for them, because Prisma compares names and columns. So the schema and migrations stay in step.

Two rules follow:

1. **Never regenerate these from the schema.** A migration generated from `schema.prisma` alone would create them without the `WHERE`. That is still correct, but larger and slower to update.
2. **The predicate must match the code.**
   - `job_applications_busy_candidate_idx` covers `ACTIVE_APPLICATION_STATUSES` plus `'hired'` (`schemas/AdminSchemas.ts`). If that list changes, the planner silently stops using the index.
   - A test fails when the two differ, and the constant's doc comment says so.
   - `candidates_talent_pool_idx` matches the `where` in `lib/talent-pool/public-talent.ts`.

Prisma sends bound parameters, which the planner sees as values when planning. The tests check that each partial index and each trigram index is usable with parameters in the shapes Prisma sends: `ILIKE ('%' || $1 || '%')`, `status IN ($2, ...)`, and `status = ANY($2::text[])`.

## Query changes that came with the indexes

None of these change what a page shows. The integration suite passes, as does `tests/integration/indexes.test.ts`, which compares results on the edge cases.

| Where | Change | Why |
|---|---|---|
| `listJobs` | Dropped the `_count: { applications }` include. The total is now the sum of the per-status counts the function already fetched with one `groupBy` over the page's job ids, under the same `applicationScope`. | The include aggregated all 1.5M applications before `LIMIT 20`: 204 ms to 10 ms. |
| `listPeople` | Same pattern: one `groupBy candidateId` over the page's ids replaces the `_count` include. | 1,164 ms to 152 ms (the rest is the exact count). |
| `listApplications` search | The three `candidate: { firstName / lastName / email }` filters became one `candidate: { OR: [...] }`. | Prisma joined `candidates` three times, once per field. The rows are the same, because every application has exactly one candidate. 5.5 s to 3.0 s. The full fix is in Remaining work. |
| `getMatchedCandidates` (raw SQL) | `NOT EXISTS (... job_id = j.id OR status = ANY(busy))` became two `NOT EXISTS`. | `NOT EXISTS (P or Q)` is the same as `NOT EXISTS (P) AND NOT EXISTS (Q)`, and each half can use an index. Checked on 90,000 rows: identical sets. 1,039 ms to 105 ms. |

**N+1 check.** No request path queries in a loop:

- Nested `include`s and `select`s are batched by Prisma into one `IN (...)` query per relation. The auto_explain log shows this: positions, latest application and job titles are one query each for the whole page.
- The per-row `_count`s above were the only per-page cost that grew with the table.
- The loops that do exist are deliberately one at a time because each calls OpenAI: `indexPendingMatches` and the backfill scripts. They are outside index scope; see audit H10 and M5.

## Considered and not added

| Index | Why not |
|---|---|
| `job_applications (status, created_at DESC)` (audit H8) | The status tab took 4.7 ms with the planner walking `job_applications_created_at_idx` backward and filtering. It chose the same plan with the composite present. It would matter only for a status under about 1% of rows. Revisit with production `pg_stat_statements`. |
| `jobs (client_id, status)`, `jobs (client_id, updated_at DESC)` (H8) | EMPLOYER jobs list and counts measured 3 to 7 ms with `jobs_client_id_idx` and 100 jobs per client. Worth adding when one client has thousands of jobs. |
| `jobs (city_id / job_category_id / type_id, status, created_at DESC)` (H8) | Filtered public lists measured 2 to 7 ms, rare filters included. |
| `job_applications (job_id, submitted_at, created_at DESC)` (H8) | The EMPLOYER applications list measured 1 to 2 ms. |
| GIN on `lower(col)` (audit H6 wording) | Prisma's `mode: 'insensitive'` sends `col ILIKE ...`, not `lower(col) LIKE ...`, so an expression index on `lower(col)` would never be used. A plain `gin_trgm_ops` on the column serves `ILIKE` directly; verified. |
| Trigram on `jobs.title` / `job_translations.title` | Both searches `OR` the title with conditions on joined tables (city, type, category, candidate). Postgres can't combine an index on one table with conditions on another, so the index would not be used. Measured: the public search stays at about 50 ms. It needs the query change below first. |
| Partial `candidates (status) WHERE cv_url IS NOT NULL AND embedded_at IS NULL` (indexing backlog) | 35 ms to 23 ms on one of the three `getPoolIndexStats` counts. Not worth a write-path index. |
| HNSW vector index (audit H4) | Changes results (approximate nearest neighbour) and needs a recall test. See Remaining work. |

## Rollout

The migrations are already ordered. One statement per file, as `CREATE INDEX CONCURRENTLY` requires:

| Step | Migration | What |
|---|---|---|
| 1 | `20261214150000_enable_pg_trgm` | `CREATE EXTENSION IF NOT EXISTS pg_trgm` |
| 2, 3 | `..150100`, `..150200` | Reconcile the two missing `jobs` indexes |
| 4 | `..150300` | Drop `jobs_status_idx` (after step 2 exists) |
| 5, 6 | `..150400`, `..150500` | Add `candidates (status, created_at)`, then drop `candidates_status_idx` |
| 7 to 14 | `..150600` to `..151300` | Partial, `cv_path` and trigram indexes |
| 15 | `..151400_verify_index_builds` | Read-only guard: stops the deploy if any index above is missing or INVALID |

**Properties.**

- Every create is `CONCURRENTLY IF NOT EXISTS` and every drop is `CONCURRENTLY IF EXISTS`. Reads and writes continue throughout, and every step is a no-op where it has already happened. That covers databases built with `db push`, which already have the `jobs` indexes.
- Each new index is created before the one it supersedes is dropped.
- No data is read, changed or deleted.
- Verified: Prisma 7's `migrate deploy` runs a single-statement file outside a transaction. All 15 steps applied cleanly to an empty database and to the 1M-row one.

**Before running on production.** This needs explicit approval, per the audit's migration rules.

1. Run `npx prisma migrate status` (read-only). Production has an unknown `cover_letter` migration (audit H2); resolve that first.
2. Check what exists: `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename IN ('jobs', 'candidates', 'job_applications');`
3. Check `SHOW statement_timeout;` for the role in `DIRECT_URL`. A concurrent build is one long statement and must not be cut off. If a timeout is set, raise it for that role for the deploy. A `SET` can't go in the migration file, because a second statement would put the file in a transaction.
4. `DIRECT_URL` must be a direct or session-mode connection, not the transaction pooler. Prisma Migrate needs a session (advisory lock), and a concurrent build spans several internal transactions.
5. Run the deploy at a quiet time. Each `CONCURRENTLY` build waits for transactions already open on its table to finish, so one long-running transaction delays it. It doesn't block other queries meanwhile. Production has few candidates since the 2026-12-08 wipe, so the builds should take seconds. At 1M rows the whole set took 18 s locally.
6. Watch progress with `SELECT * FROM pg_stat_progress_create_index;`.

**Failed builds.** A concurrent build that fails, for example a cancelled session or a deadlock, leaves an INVALID index. Postgres keeps updating it but never uses it. Step 15 stops the deploy and names it. To recover:

1. `DROP INDEX CONCURRENTLY IF EXISTS "<name>";` for each index listed.
2. `npx prisma migrate resolve --rolled-back <migration that creates it>`. If it isn't the last applied step, do the same for every later step too; they are all idempotent.
3. `npx prisma migrate deploy`.

**Rollback.** These migrations add no data and no constraints, so rolling back means dropping indexes only. `DROP INDEX CONCURRENTLY IF EXISTS` each added index, and recreate `jobs_status_idx` and `candidates_status_idx` concurrently if wanted. Revert the query changes with the code; they don't depend on the indexes for correctness.

**After a week in production.** Confirm the new indexes are used, and look for unused ones:

```sql
SELECT relname, indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid))
FROM pg_stat_user_indexes WHERE schemaname = 'public' ORDER BY idx_scan, relname;
```

Candidates to review then, not before, because a few days of statistics are needed:

- `job_category_translations_locale_name_idx`: no current query filters or orders by locale and name.
- `users_role_idx`.

## Write cost

At 1M candidates the new candidate indexes total about 200 MB:

| Index | Size |
|---|---|
| Four trigram indexes | 115 MB |
| `cv_path` | 53 MB |
| `(status, created_at)` | 31 MB |
| Talent pool partial | 3 MB |

Against that, dropping `candidates_status_idx` saves 7 MB. On `job_applications` the additions are about 66 MB.

Candidate inserts come from public applications and Job Matching sign-ups, a low and bursty rate. GIN indexes buffer inserts in a pending list (`fastupdate`), so a single insert stays cheap. The background vector and profile updates write only `cv_text`, `cv_hash`, `embedding`, `embedded_at` and `talent_profile*`. None of the trigram or `cv_path` indexes cover those columns, so the updates don't touch them. `talent_profile_at` is indexed by the partial index only.

## Remaining work

Ordered by impact at the target scale. None of it was done here: each item changes query code beyond index support, or changes results.

1. **Applications search: 3.0 s.**
   - The `OR` across the candidate and job joins forces a walk of every application.
   - Measured alternative: resolve matching ids with two indexed subqueries, `candidate_id IN (SELECT ... trigram)` and `job_id IN (SELECT ... trigram)`, then page. That ran in **54 ms**, with a trigram index on `jobs.title`.
   - Prisma can't express `IN (subquery)`, so it needs `$queryRaw` for the id step. A structural change, for approval.
2. **Vector search: 105 ms at 140k vectors, and linear (audit H4).** An HNSW index (`vector_cosine_ops`) with pgvector 0.8 iterative scans. It returns approximate results, so it needs the recall test described in H4 before shipping.
3. **Exact counts and OFFSET on every list (audit H7).**
   - The talent pool count is 137 to 152 ms at 1M candidates, and grows linearly.
   - Options: capped counts ("10,000+") or keyset pagination.
4. **Dashboard "top jobs" (audit H11): about 250 ms.** It orders jobs by application count, which needs a global aggregate on every dashboard load. Cache it, or keep a counter.
5. **`getCandidateJobOptions` loads every job, about 145 ms at 200k jobs.** It renders all of them into one select on the "add candidate" form. It needs a search-as-you-type picker. A product decision, not an index.
6. **`_count` includes on catalog lists.** Clients, cities, job types, campaigns and positions use the same `_count` pattern. Fine at today's sizes. For clients at thousands of rows, apply the `listJobs` pattern.
7. **Public jobs search: about 50 ms.** It filters published jobs row by row. It becomes the next hotspot past a few hundred thousand published jobs, and would need a `tsvector` search column (audit H6, step 5).
8. **`listPeople` fetches `cv_text` and `talent_profile` for every row (audit H9).** The include returns all scalar columns. Selecting only what the table shows cuts the rows read per page.

## Skills taxonomy (`20261214180000_skills_taxonomy`)

New, empty tables, so the indexes are created inside the migration's transaction (no `CONCURRENTLY` needed).

| Index | Serves |
|---|---|
| `candidate_skills_pkey (candidate_id, skill_id)` | a person's skills; the candidate FK and its cascade |
| `candidate_skills_skill_id_candidate_id_idx (skill_id, candidate_id)` | matching (`rankCandidatesForJob` joins the job's skills to people by `skill_id`); the skill FK's RESTRICT check |
| `job_skills_pkey (job_id, skill_id)` | a job's skills; the job FK and its cascade |
| `job_skills_skill_id_idx` | jobs asking for a skill; the skill FK's RESTRICT check |
| `skills_normalized_name_key`, `skill_aliases_normalized_alias_key`, `skill_translations_normalized_name_locale_key` | exact resolving of free text (`resolveSkillTerms`) |
| `skills_name_trgm_idx` (GIN, `gin_trgm_ops`) | catalog search, `name ILIKE '%q%'` |
| `skills_category_idx` | category filter |

Not added:

- `INCLUDE (proficiency)` on the matching index. Prisma can't declare it, so a later `migrate diff` would drop it. The default ranking (`onlyOpen`) reads `candidates` for the status anyway.
- Trigram indexes on aliases and translations. The catalog is expected to stay in the thousands of rows, where a scan of those tables is cheaper than maintaining the indexes. Add them if `searchSkills` shows up in slow-query logs.

Scale note, not measured yet: the ranking aggregates every `candidate_skills` row for the job's skills. With a common skill held by hundreds of thousands of people, that is a large group-by per call. Measure it on `workbuckle_perf_test` with synthetic skill rows before wiring it into a page. The likely fix is to pre-filter candidates (vector top-N or talent-pool filters) and score only those.
