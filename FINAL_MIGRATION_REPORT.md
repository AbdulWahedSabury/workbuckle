# Final migration report

## Repository state

- `prisma/schema.prisma` passes `prisma validate`; Prisma Client generation succeeds.
- The repository contains 60 ordered migration directories, ending with `20261214230000_application_history_audit`.
- Static inventory found a `migration.sql` in all 60 directories with valid sortable timestamp prefixes. `prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script` rendered successfully; this validates schema DDL generation, not migration replay or drift.
- Migrations include staged NOT VALID/VALIDATE checks, data-preserving candidate/application table evolution, and standalone concurrent-index steps. The latest event-history migration widens event value columns and permits null values; it does not delete history.
- No migration was applied during this audit. No application or database records were changed.

## Migration checks run

- `npx prisma validate`: passed.
- `npx prisma generate`: passed.
- `npx prisma migrate status`: could not complete; the Prisma schema engine returned an error while reaching the configured database. The command made no changes.
- A fresh-database migration replay, schema-to-migration diff, live foreign-key/index/check catalog comparison, and production `_prisma_migrations` inspection could not be completed because no database connection was available.

The earlier `DATABASE_AUDIT.md` records a production-only migration named `20261118120000_candidate_cover_letter` and a `candidates.cover_letter` column absent from the repository schema/migration history. That evidence is from the prior supplied production inventory, not a live check in this audit. Treat production migration/schema drift as unresolved until verified. Do not generate or deploy a production diff before reconciling it.

## Data-preservation assessment

The current migration sources retain old application contact data in `legacy_*` columns and retain embedding source data while versioned rows are backfilled. The application-history migration is non-destructive. Some older historical migrations include intentional schema changes, including dropping `jobs.job_type_id`; this audit did not execute them. The current contents and migration state of production records could not be verified. No claim is made that production records are intact based solely on source files.

## Required before release

1. On a protected staging clone, replay all 60 migrations from empty and compare the resulting catalog with Prisma schema plus documented SQL-only objects (RLS flags, CHECKs, triggers, vector opclasses, partial indexes).
2. Compare the production migration table and actual catalog read-only against the repository; specifically resolve the known production-only migration/column discrepancy.
3. Run data-integrity diagnostics for FK orphans, duplicate keys, salary/check violations, hire/capacity reconciliation, embeddings, and candidate/user links.
4. Review every proposed production migration plan and backup before applying. This report does not authorize applying migrations.
