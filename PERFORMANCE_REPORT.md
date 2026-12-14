# Performance report

## Current design

- Prisma uses a process-global `pg.Pool` with max 2 connections by default, configurable via `DB_POOL_MAX` up to 10. Serverless total connections must be budgeted as maximum instances × per-process max, plus workers and operator/monitor clients.
- PostgreSQL is the durable queue; there is no Redis queue. Outbox, embedding, and AI matching work states and ages are included in the protected health endpoint.
- Large-table access paths have B-tree, partial, trigram GIN, and HNSW indexes described in `prisma/INDEX_STRATEGY.md`. Concurrent indexes are isolated into non-transactional migrations.
- `GET /api/ops/database-health` provides aggregate pool, transaction, deadlock, autovacuum/dead-tuple, index-use, queue, and optional `pg_stat_statements` metrics. It omits SQL text and personal data and is protected by `OPERATIONS_HEALTH_TOKEN`.

## Baselines available

The existing index strategy report records one warm synthetic run using 1M candidates and 1.5M applications. Examples: admin talent-pool list 1,164 ms → 152 ms; talent-pool search 497 ms → 15 ms; matched candidates 1,039 ms → 105 ms; admin application search remains about 3,001 ms. These are local synthetic measurements, not production SLOs.

## Unverified in this audit

- Performance integration tests, including `tests/integration/indexes.test.ts`, could not connect to their test database.
- No live `EXPLAIN (ANALYZE, BUFFERS)`, production index usage/validity, table growth/bloat, autovacuum health, deadlocks, pool saturation, queue lag, or vector latency sample was collected.
- `pg_stat_statements` installation, preload support, grants, reset interval, and query visibility are unknown. The endpoint reports it unavailable when not installed/readable.
- Dead tuple percentage is a vacuum signal, not exact physical bloat measurement. No host memory or PostgreSQL tuning parameters were changed.

## Operational actions

Provision `OPERATIONS_HEALTH_TOKEN`, poll the endpoint from a restricted monitor, configure representative alert windows, then capture query IDs and plans in a restricted database console. Validate pool budget against the hosting instance maximum and provider connection limit. Complete these checks in staging/production before certifying scale readiness.
