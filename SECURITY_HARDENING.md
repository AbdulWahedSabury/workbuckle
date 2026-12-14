# Security hardening review

Reviewed against `prisma/schema.prisma`, migration SQL, `lib/prisma.ts`, the Auth.js
configuration, CV storage handlers, rate limiting, and the tenant-isolation integration
tests. This is a source review; no production database or Supabase project was accessed.

## Database connection and RLS status

The application creates `PrismaPg` with `DATABASE_URL`; that adapter uses a `pg` pool.
No tenant context is currently set on database transactions. Authorization for the
panel is application-side: `loadPanelUser` reloads the role and `client_memberships`,
and `jobScope` / `applicationScope` are merged into queries. `tests/integration/tenant-
isolation.test.ts` exercises cross-client reads and writes.

Migrations enable RLS on the tables listed below, but define no policies and do not
`FORCE ROW LEVEL SECURITY`. The original `20261104120000_enable_rls` migration states
that Prisma connects as the table owner. The database role behind the currently
configured production `DATABASE_URL` was not independently verified, so it is not safe
to claim that RLS currently protects Prisma traffic. Existing RLS blocks Supabase
`anon`/`authenticated` access where those roles lack policies; owner and `BYPASSRLS`
roles can bypass it.

Do not add tenant policies or force RLS until all of these are completed:

1. Provision and verify a dedicated runtime role with `NOBYPASSRLS`, no table ownership,
   and only the grants required by the app. Keep migration/owner credentials separate.
2. Verify role attributes and effective grants in each deployed environment using
   `pg_roles`/`has_table_privilege`; never print or log connection URLs.
3. Add transaction wrappers for every tenant-scoped query that set `app.user_id` and
   tenant context with transaction-local `set_config(..., true)`. The context must be
   established and consumed on the same Prisma interactive transaction/pooled
   connection. Add a real PostgreSQL integration test proving context does not leak
   when a pooled connection is reused.
4. Convert and audit every query, nested relation, worker, and Auth.js adapter path that
   reads/writes protected tables. A missing context should deny access. Public jobs need
   a distinct read policy limited to published jobs. Candidate records must never be
   made public by that policy.
5. Test migrations and all affected application queries under the actual non-owner
   runtime role before setting `FORCE ROW LEVEL SECURITY` or changing production role
   routing.

### RLS catalog inventory from migrations

RLS is enabled in the checked-in migrations on: `_prisma_migrations`, `accounts`,
`admin_notifications`, `ai_matching_backfill`, `ai_matching_results`, `ai_matching_work`,
`application_events`, `campaign_translations`, `campaigns`, `candidate_embeddings`,
`candidate_positions`, `candidate_skills`, `candidates`, `cities`, `client_memberships`,
`clients`, `cv_extractions`, `cv_suggestions`, `embedding_work`, `faq_translations`,
`faqs`, `job_applications`, `job_categories`, `job_category_translations`, `job_embeddings`,
`job_skills`, `job_translations`, `job_types`, `job_type_translations`, `jobs`,
`outbox_deliveries`, `outbox_events`, `positions`, `public_match_requests`, `rate_limits`,
`sessions`, `site_settings`, `skill_aliases`, `skill_translations`, `skills`,
`talent_search_requests`, `users`, and `verification_tokens`.

That is migration inventory only, not a live catalog check. `prisma/schema.prisma` is the
source of models; any new model/table must be added to a live-vs-schema RLS drift check.
`_prisma_migrations` and the queue/cache/rate-limit tables are intentionally outside
tenant-scoped policies; they are internal operational data and should only be available
to narrowly granted service roles. Public reference tables (cities, job types,
categories, translations, skills, positions, FAQs, campaigns) require explicit
read-only public policies if the browser ever accesses Postgres directly. They should
not inherit candidate or client-member access rules.

Tenant-sensitive tables are `clients`, `client_memberships`, `jobs`, `job_applications`,
`candidates`, `application_events`, `candidate_embeddings`, `job_embeddings`,
`candidate_skills`, `candidate_positions`, and `ai_matching_results`. Several are
candidate-global rather than tenant-owned: client accounts may only see candidate data
through submitted applications for their own jobs. `users`, `accounts`, and `sessions`
are user-owned identity data, not client-owned rows. Outbox, work, extraction cache,
matching-work, public request, and rate-limit tables are system-owned and are excluded
from tenant policies; worker access should use a separate service role.

## Authentication and authorization

- The active login provider is Credentials; passwords use Node `scrypt` (N=16384,
  r=8, p=1) with random salts and timing-safe comparison. Password hashes are nullable
  for OAuth-only records. Keep parameters versioned/upgradable and benchmark on the
  production runtime before increasing cost.
- Auth.js uses JWT sessions (8 hour max age). The Prisma Account model has plaintext
  `refresh_token`, `access_token`, and `id_token` fields for future OAuth providers;
  no OAuth provider is currently configured. Before adding one, encrypt tokens with a
  managed key and restrict account reads; database encryption at rest alone does not
  protect tokens from application/database readers.
- Panel authorization reloads current role and memberships from the database, and
  admin actions require server-side checks. Client scopes derive only from persisted
  memberships, never request parameters or legacy `users.client_id`.
- Existing cross-tenant integration coverage is in
  `tests/integration/tenant-isolation.test.ts`. It tests application authorization,
  not PostgreSQL RLS, because current Prisma queries do not carry transaction-local
  tenant context.

## CV privacy and object storage

New uploads now persist an internal `private://cv-uploads/<key>` locator. The route
checks server-side authorization and issues a signed URL with a 60-second lifetime;
responses are marked `Cache-Control: no-store`. Legacy public URLs remain resolvable
for migration compatibility, so the Supabase `cv-uploads` bucket must be made private
in the Supabase project before claiming old objects are private. This review did not
change remote bucket configuration. After verifying the bucket is private, run a
controlled check that anonymous object reads fail and authorized signed URLs expire.
Do not expose `cvUrl` values from APIs or client components; return only authorized CV
download routes. Retain `cvPath` as the object key and never treat it as authorization.

## Rate limiting, SQL, and logs

Login limits are shared through atomic parameterized SQL and store SHA-256 keys rather
than raw email/IP. When `TRUSTED_IP_HEADER` is unset, `clientIp` accepts the first
`x-forwarded-for` value, which is safe only when the ingress proxy overwrites it.
Production must set a trusted proxy header. The limiter now fails closed when its
database write fails and logs only a generic limiter name and decision, not a driver error.

Production SQL uses Prisma tagged-template raw queries; remaining `Unsafe` calls found
are tests using fixed SQL or fixed test table names. Keep user input out of dynamic SQL
identifiers. CV and auth handlers generally log generic messages, but errors from
unrelated notification, captcha, settings, and global error paths should be reviewed
before enabling centralized logging, since upstream exceptions can contain request data.

## Validation and rollout

The cross-tenant integration suite should run against a disposable PostgreSQL database.
Then add a separate RLS test suite using the proposed `NOBYPASSRLS` runtime role before
any RLS enforcement change. Production rollout needs a verified role/grant report,
private-bucket verification, trusted proxy configuration, and monitoring for policy
denials and rate-limit storage errors. No production data was changed in this review.
