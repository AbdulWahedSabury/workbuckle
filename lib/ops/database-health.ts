import 'server-only';
import { performance } from 'node:perf_hooks';
import { prisma, getDatabasePoolMetrics } from '@/lib/prisma';

const MONITORED_TABLES = [
  'jobs', 'candidates', 'job_applications', 'application_events',
  'candidate_embeddings', 'job_embeddings', 'outbox_events', 'embedding_work', 'ai_matching_work',
];

export async function getDatabaseHealthReport() {
  const started = performance.now();
  await prisma.$queryRaw`SELECT 1`;
  const databasePingMs = Math.round((performance.now() - started) * 100) / 100;

  const [db, locks, tableStats, indexStats, queues, extension] = await Promise.all([
    prisma.$queryRaw<{ version: string; database: string; statsReset: Date | null }[]>`
      SELECT current_setting('server_version') AS version, current_database() AS database,
        (SELECT stats_reset FROM pg_stat_database WHERE datname = current_database()) AS "statsReset"`,
    prisma.$queryRaw<{ openTransactions: number; oldestTransactionSeconds: number | null; waitingQueries: number; deadlocks: string }[]>`
      SELECT
        count(*) FILTER (WHERE xact_start < now() - interval '5 minutes')::int AS "openTransactions",
        max(extract(epoch FROM now() - xact_start)) FILTER (WHERE xact_start < now() - interval '5 minutes') AS "oldestTransactionSeconds",
        (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock') AS "waitingQueries",
        (SELECT deadlocks::text FROM pg_stat_database WHERE datname = current_database()) AS deadlocks
      FROM pg_stat_activity
      WHERE datname = current_database() AND pid <> pg_backend_pid() AND xact_start IS NOT NULL`,
    prisma.$queryRaw<{
      table: string; liveRows: string; deadRows: string; deadTuplePercent: number;
      totalBytes: string; lastAutovacuum: Date | null; lastAutoanalyze: Date | null; vacuumCount: number; autoVacuumCount: number;
    }[]>`
      SELECT s.relname AS table, s.n_live_tup::text AS "liveRows", s.n_dead_tup::text AS "deadRows",
        CASE WHEN s.n_live_tup + s.n_dead_tup = 0 THEN 0
          ELSE round(100.0 * s.n_dead_tup / (s.n_live_tup + s.n_dead_tup), 2) END AS "deadTuplePercent",
        pg_total_relation_size(s.relid)::text AS "totalBytes", s.last_autovacuum AS "lastAutovacuum",
        s.last_autoanalyze AS "lastAutoanalyze", s.vacuum_count::int AS "vacuumCount",
        s.autovacuum_count::int AS "autoVacuumCount"
      FROM pg_stat_user_tables s
      WHERE s.schemaname = 'public' AND s.relname = ANY(${MONITORED_TABLES}::text[])
      ORDER BY pg_total_relation_size(s.relid) DESC`,
    prisma.$queryRaw<{
      table: string; index: string; scans: string; sizeBytes: string; isUnique: boolean;
      potentialRedundantWith: string | null;
    }[]>`
      WITH indexes AS (
        SELECT t.relname AS table_name, i.indexrelid, ci.relname AS index_name, am.amname,
          i.indisunique AS is_unique, i.indisprimary AS is_primary, i.indpred IS NOT NULL AS is_partial,
          i.indnkeyatts, bool_or(k.attnum = 0) AS has_expression,
          array_agg(a.attname ORDER BY k.ordinality)
            FILTER (WHERE k.ordinality <= i.indnkeyatts AND a.attname IS NOT NULL) AS key_columns,
          coalesce(s.idx_scan, 0) AS scans
        FROM pg_index i
        JOIN pg_class t ON t.oid = i.indrelid
        JOIN pg_class ci ON ci.oid = i.indexrelid
        JOIN pg_am am ON am.oid = ci.relam
        LEFT JOIN pg_stat_user_indexes s ON s.indexrelid = i.indexrelid
        CROSS JOIN LATERAL unnest(i.indkey::smallint[]) WITH ORDINALITY k(attnum, ordinality)
        LEFT JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
        WHERE t.relnamespace = 'public'::regnamespace AND t.relname = ANY(${MONITORED_TABLES}::text[])
        GROUP BY t.relname, i.indexrelid, ci.relname, am.amname, i.indisunique, i.indisprimary,
          (i.indpred IS NOT NULL), i.indnkeyatts, s.idx_scan
      )
      SELECT small.table_name AS table, small.index_name AS index, small.scans::text AS scans,
        pg_relation_size(small.indexrelid)::text AS "sizeBytes", small.is_unique AS "isUnique",
        min(big.index_name) FILTER (WHERE big.index_name IS NOT NULL) AS "potentialRedundantWith"
      FROM indexes small
      LEFT JOIN indexes big ON big.table_name = small.table_name AND big.amname = 'btree' AND small.amname = 'btree'
        AND NOT big.is_partial AND NOT small.is_partial
        AND NOT big.has_expression AND NOT small.has_expression
        AND NOT small.is_unique
        AND cardinality(small.key_columns) < cardinality(big.key_columns)
        AND big.key_columns[1:cardinality(small.key_columns)] = small.key_columns
      WHERE NOT small.is_primary
      GROUP BY small.table_name, small.indexrelid, small.index_name, small.scans, small.is_unique
      ORDER BY small.table_name, small.index_name`,
    prisma.$queryRaw<{ queue: string; state: string; count: number; oldestAgeSeconds: number | null }[]>`
      SELECT queue, state, count(*)::int AS count,
        max(extract(epoch FROM now() - oldest))::int AS "oldestAgeSeconds"
      FROM (
        SELECT 'outbox' AS queue, status::text AS state, created_at AS oldest FROM outbox_events WHERE status <> 'COMPLETE'
        UNION ALL
        SELECT 'embedding' AS queue, status::text AS state, created_at AS oldest FROM embedding_work WHERE status <> 'COMPLETE'
        UNION ALL
        SELECT 'ai_matching' AS queue, status::text AS state, created_at AS oldest FROM ai_matching_work WHERE status <> 'COMPLETE'
      ) work GROUP BY queue, state ORDER BY queue, state`,
    prisma.$queryRaw<{ installed: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_stat_statements') AS installed`,
  ]);

  let queryStats: { available: boolean; statsReset?: Date | null; topExpensive?: unknown[]; vectorSearch?: unknown[] } = { available: false };
  if (extension[0]?.installed) {
    try {
      const [stats] = await prisma.$queryRaw<{ topExpensive: unknown[]; vectorSearch: unknown[] }[]>`
        WITH statements AS (
          SELECT queryid::text AS query_id, query, to_jsonb(s) AS metrics
          FROM pg_stat_statements s
          WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
        ), shaped AS (
          SELECT query_id, query,
            coalesce((metrics->>'calls')::bigint, 0) AS calls,
            coalesce((metrics->>'total_exec_time')::float8, (metrics->>'total_time')::float8, 0) AS total_ms,
            coalesce((metrics->>'mean_exec_time')::float8, (metrics->>'mean_time')::float8, 0) AS mean_ms,
            coalesce((metrics->>'max_exec_time')::float8, (metrics->>'max_time')::float8, 0) AS max_ms,
            coalesce((metrics->>'rows')::bigint, 0) AS rows,
            coalesce((metrics->>'shared_blks_read')::bigint, 0) AS shared_reads,
            coalesce((metrics->>'temp_blks_written')::bigint, 0) AS temp_writes
          FROM statements
        )
        SELECT (SELECT jsonb_agg(jsonb_build_object('queryId', query_id, 'calls', calls, 'totalMs', round(total_ms::numeric, 1),
              'meanMs', round(mean_ms::numeric, 2), 'maxMs', round(max_ms::numeric, 2), 'rows', rows,
              'sharedReads', shared_reads, 'tempWrites', temp_writes)
            ORDER BY total_ms DESC) FROM (SELECT * FROM shaped ORDER BY total_ms DESC LIMIT 10) topq) AS "topExpensive",
          (SELECT jsonb_agg(jsonb_build_object('queryId', query_id, 'calls', calls, 'meanMs', round(mean_ms::numeric, 2),
              'maxMs', round(max_ms::numeric, 2), 'sharedReads', shared_reads)
            ORDER BY total_ms DESC) FROM (SELECT * FROM shaped WHERE query ILIKE '%<=>%' ORDER BY total_ms DESC LIMIT 20) vectors) AS "vectorSearch"`;
      queryStats = { available: true, statsReset: db[0]?.statsReset ?? null, ...stats };
    } catch {
      // Extension may be installed without the expected schema/grants. Do not expose SQL or driver details.
      queryStats = { available: false };
    }
  }

  const pool = getDatabasePoolMetrics();
  const warnings: string[] = [];
  if (pool.waiting > 0) warnings.push('pool_waiting_clients');
  if (pool.errors > 0) warnings.push('pool_errors_since_process_start');
  if ((locks[0]?.openTransactions ?? 0) > 0) warnings.push('long_running_transactions');
  if (tableStats.some((table) => Number(table.deadRows) >= 10_000 && table.deadTuplePercent >= 20)) {
    warnings.push('high_dead_tuple_estimate');
  }
  if (queues.some((queue) => queue.state === 'DEAD' || queue.state === 'FAILED')) warnings.push('background_work_failures');

  return {
    checkedAt: new Date().toISOString(),
    status: warnings.length ? 'degraded' : 'ok',
    warnings,
    database: { version: db[0]?.version, database: db[0]?.database, pingMs: databasePingMs },
    pool,
    transactions: locks[0] ?? null,
    tables: tableStats,
    indexes: {
      statsReset: db[0]?.statsReset ?? null,
      monitored: indexStats,
      unused: indexStats.filter((item) => item.scans === '0' && !item.isUnique),
      potentialRedundancy: indexStats.filter((item) => item.potentialRedundantWith !== null),
    },
    queryStats,
    queues,
    redis: { configured: false, note: 'Workbuckle currently uses PostgreSQL-backed queues.' },
  };
}
