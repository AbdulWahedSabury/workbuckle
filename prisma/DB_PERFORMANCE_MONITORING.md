# Database performance monitoring

## Health report

`GET /api/ops/database-health` returns a no-store operational report. Send
`Authorization: Bearer <OPERATIONS_HEALTH_TOKEN>`; without a configured token the route
returns 404. Provision a high-entropy secret in the deployment secret manager and limit
access to the monitoring system. The response includes no CV content, candidate/job
identifiers, emails, SQL text, parameter values, or connection URLs.

The report covers:

- PostgreSQL version, a `SELECT 1` latency sample, and this process's pool maximum,
  active/idle/waiting connections, and pool-error count.
- Transactions open over five minutes, lock-waiting sessions, and cumulative database
  deadlocks.
- Estimated live/dead row counts, dead-tuple percentage, table/index storage, and
  last autovacuum/autoanalyze times for the larger application and queue tables.
- Index scan counts, zero-scan non-unique indexes, possible non-partial prefix-redundant
  indexes, index sizes, and the PostgreSQL statistics reset time. These are review
  candidates, not automatic drop recommendations.
- Outbox, embedding, and AI matching work counts by state and oldest item age. Redis is
  explicitly reported as unconfigured: Workbuckle uses PostgreSQL-backed durable queues.
- When `pg_stat_statements` is installed and queryable: the ten highest cumulative-time
  normalized statements by query ID, plus aggregates for normalized statements containing
  the pgvector distance operator. Raw query text is deliberately omitted.

The report marks itself `degraded` for pool waiters/errors, transactions over five minutes,
high estimated dead tuples, or failed/dead background work. Deadlock counts and queue
ages are included as measurements; configure alert thresholds against sampled changes
and the service's latency targets rather than treating cumulative counters as instantaneous
failures.

A missing extension or insufficient stats-view grants is reported as unavailable; it does
not expose an error message or make an inference from missing data. Install/enable
`pg_stat_statements` only after confirming the host supports it and its preload/restart
requirements. No extension migration is included because the host is not known.

## Connection pool

`lib/prisma.ts` now constructs one `pg.Pool` per warm process and passes it to Prisma's
installed `PrismaPg` adapter. Defaults are `max=2`, `idleTimeoutMillis=30000`, and
`connectionTimeoutMillis=5000`. `DB_POOL_MAX` can tune the per-process maximum from 1 to
10; invalid values use 2. A process-global singleton reuses the pool across hot reloads.

Budget total connections as:

```
serverless max instances × DB_POOL_MAX + worker processes × worker pool max + monitor/admin clients
```

Start with 2 for serverless and raise only after observing queue wait and database
connection utilization. Keep the sum below the provider's connection limit with headroom
for migrations, backups, and operator sessions. If the deployment uses a transaction
pooler, validate prepared statements and interactive transactions with that provider;
this code does not assume a direct endpoint. Consider a provider-side pooler if serverless
scale makes process pools exceed the connection budget.

## Query baselines

`prisma/INDEX_STRATEGY.md` records synthetic 1M-candidate / 1.5M-application baseline
runs and before/after timings for the measured high-volume paths. It describes the dataset,
query functions, plans, index comparisons, and known remaining slow application search.
These are local synthetic baselines, not production SLOs. Capture production
`pg_stat_statements` after a representative traffic window and compare by query ID; reset
statistics only as an explicit operator action, because that discards the comparison window.

Initial review signals (tune to the host and observed workload):

- Alert on nonzero waiting pool clients sustained for several minutes or pool utilization
  repeatedly above 80%; inspect serverless instance count before increasing pool size.
- Investigate transactions older than five minutes and any rising deadlock count. Compare
  deadlocks between samples because the counter is cumulative since stats reset.
- Review monitored tables above 20% dead tuples or with stale autovacuum timestamps and
  material write volume. Do not manually vacuum or change autovacuum settings from this
  health check.
- Alert on outbox/embedding/matching `DEAD` or sustained `FAILED` rows and on oldest queue
  age breaching the processing latency target. No queue-age SLO is defined in the repo;
  set it with the service owner before paging.
- Establish vector-search mean/max latency from `pg_stat_statements` after the extension is
  enabled. The distance-operator aggregate is database-wide and may combine several vector
  query shapes; inspect query IDs and plans in a restricted database console when tuning.

## Index use and bloat

`pg_stat_user_indexes.idx_scan = 0` is meaningful only over a representative period since
`pg_stat_database.stats_reset`. An index with zero scans may still serve a rare report,
uniqueness, foreign-key deletion check, or a new deployment's future path. Confirm
constraints and workload before proposing a drop. The report's redundant-index detector
only flags non-partial indexes where a shorter leading key sequence is covered by a longer
index using the same access method; operator classes, sort order, included columns, and
write cost still require manual review.

Dead-tuple ratio is a vacuum/bloat signal, not a physical bloat measurement. PostgreSQL
statistics estimate tuples; actual bloat needs an approved extension/tool or a controlled
`pgstattuple` inspection. Monitor table and index bytes over time rather than treating one
snapshot as growth. Keep autovacuum enabled, verify vacuum/analyze activity on high-write
`job_applications`, `application_events`, embedding, and queue tables, and configure
retention for completed queue events according to the agreed audit policy. Do not change
`shared_buffers`, `work_mem`, `maintenance_work_mem`, autovacuum thresholds, or other host
parameters until provider, machine memory, connection count, and workload are known.

## Operational notes

The endpoint executes read-only catalog/statistics queries plus aggregate queue counts. It
is not an availability probe for AI providers, SMTP, object storage, or Redis. Worker
counters and retry/dead-letter behavior are documented in `BACKGROUND_PROCESSING.md`.
The outbox worker logs event IDs/types only; its payload is not included in health output.
Use alerting/retention in the deployment monitoring platform; this endpoint does not store
health samples in application tables.
