# Final database architecture

**Review date:** 2026-12-14  
**Scope:** repository schema, migrations, services, and tests. Production catalog state was not reachable during this audit.

## Data domains

- **Identity:** Auth.js `users`, `accounts`, `sessions`, `verification_tokens`; panel sign-in currently uses Credentials and scrypt password hashes. OAuth token columns exist but no OAuth provider is configured.
- **Recruitment:** `jobs` belong to a `client`; `job_applications` link one candidate to one job. Each application retains its own contact snapshot in nullable `legacy_*` fields. `application_events` records pipeline and review-field history.
- **Candidates:** `candidates.user_id` is nullable and unique with `ON DELETE RESTRICT`. A null link supports guests. `lib/candidates/user-link.ts` supports ownership linking, but it has no production caller, candidate registration route, or user-facing account-claim flow.
- **Catalog/taxonomy:** positions and skills are separate normalized tables. `candidate_skills` and `job_skills` carry confirmed skills and job requirements; aliases and translations support search and display.
- **Compensation:** legacy `jobs.salary` remains for compatibility; nullable `salary_min`, `salary_max`, `salary_currency`, and `salary_period` provide structured values. Checks enforce shape and range while text-only legacy records remain readable.
- **AI:** `candidate_embeddings` and `job_embeddings` store 384-dimensional vectors with model, model version, content hash, and timestamp. Work is versioned and retriable. `ai_matching_results` stores bounded component/overall scores, explanation, source hashes, and scoring version; reads screen stale results.
- **Background processing:** PostgreSQL `outbox_events` plus receipts and queue/work tables provide durable work. Workers use leases, `SKIP LOCKED`, retries, and dead-letter states. Redis/BullMQ is not configured.

## Integrity and access

The checked-in migrations define foreign keys, uniqueness, status/enum-like and cross-column CHECK constraints. `prisma/CONSTRAINTS.md` maps checks to application validation. Candidate/job application uniqueness and candidate/user uniqueness are backed by database unique indexes. Job capacity has a database bound and the hiring service applies capacity changes transactionally.

Client authorization is enforced in server-side queries and actions through `client_memberships`, job scope, and application scope. A client sees submitted applications for its jobs; candidates and the talent pool remain agency data. Existing tests encode cross-client behavior. However, the application database role and PostgreSQL RLS policies are not a second enforcement layer: migrations enable RLS but define no policies or `FORCE ROW LEVEL SECURITY`, and runtime transaction-local tenant context is not set. The production role attributes were not verified.

## Indexing

`prisma/INDEX_STRATEGY.md` describes migration-managed B-tree, GIN/trigram, partial, and HNSW indexes and synthetic query comparisons. Large indexes use concurrent builds in standalone migrations. `application_events(application_id, created_at)` serves the timeline. Live index validity and usage in production were not checked.

## Connection management

The runtime uses Prisma's installed PostgreSQL adapter over a shared per-process `pg.Pool`, with max 2 connections by default (`DB_POOL_MAX`, bounded to 10), 30-second idle timeout, and 5-second connection timeout. Total deployment connections still depend on serverless instance count, worker count, and provider pooler behavior.

## Recovery boundary

The schema and migration files describe intended data structures, not a backup. No provider backup/PITR configuration, retention period, or restore drill evidence is in the repository. Recovery readiness remains unverified.
