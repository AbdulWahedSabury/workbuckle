// Verifies the SHA-256 columns against their original sources. READ-ONLY unless --apply.
//
//   pnpm hashes:verify                   malformed hashes only (cheap: no CV downloads for good rows)
//   pnpm hashes:verify --scope=all       re-hash every stored CV file and every job's text
//   pnpm hashes:verify --apply           mark rows whose hash is wrong for re-indexing
//   A database that isn't on this machine (production) also needs --yes.
//
// Never invents a hash. A wrong one is set to NULL with embedded_at = NULL, and
// `pnpm embeddings:backfill` (or opening the profile in the admin) rebuilds it
// from the original CV file or job text. cv_extractions rows are only reported:
// remove them by hand, see prisma/CONSTRAINTS.md. Prints ids and statuses only,
// never CV contents.
import 'dotenv/config';
import { prisma } from '@/lib/prisma';
import { downloadCv } from '@/lib/cv-storage';
import { compareStoredHash, type StoredHashStatus } from '@/lib/hashes';
import { jobEmbeddingHashes } from '@/lib/matching/indexing';
import {
  candidateHashPage,
  checkCandidateHash,
  countMalformedHashes,
  jobIdsWithEmbeddingHash,
  markCandidateForReindex,
  markJobForReindex,
  type CandidateHashStatus,
} from '@/lib/integrity/hash-audit';

const PAGE = 100;
const apply = process.argv.includes('--apply');
const confirmed = process.argv.includes('--yes');
const scopeAll = process.argv.includes('--scope=all');

/** Statuses that mean the stored hash is wrong and the row should be re-indexed. */
const NEEDS_REINDEX = new Set<CandidateHashStatus>(['malformed', 'mismatch']);

function databaseHost(): string {
  try {
    return new URL(process.env.DATABASE_URL ?? '').hostname;
  } catch {
    return '';
  }
}

function tally<K extends string>(counts: Map<K, number>, key: K): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

async function verifyCandidates(): Promise<void> {
  const counts = new Map<CandidateHashStatus, number>();
  let marked = 0;
  let afterId: string | null = null;
  for (;;) {
    const page = await candidateHashPage(afterId, PAGE, !scopeAll);
    if (page.length === 0) break;
    for (const row of page) {
      const status = await checkCandidateHash(row, downloadCv);
      tally(counts, status);
      if (status !== 'ok') console.log(`  candidate ${row.id}: ${status}`);
      if (apply && NEEDS_REINDEX.has(status) && (await markCandidateForReindex(row))) marked += 1;
    }
    afterId = page[page.length - 1].id;
  }
  console.log('Candidates (cv_hash):', Object.fromEntries(counts), apply ? `marked for re-index: ${marked}` : '');
}

async function verifyJobs(): Promise<void> {
  const counts = new Map<StoredHashStatus, number>();
  let marked = 0;
  let afterId: string | null = null;
  for (;;) {
    const ids = await jobIdsWithEmbeddingHash(afterId, PAGE);
    if (ids.length === 0) break;
    for (const id of ids) {
      const hashes = await jobEmbeddingHashes(id);
      if (!hashes || hashes.stored === null) continue;
      // mismatch here usually means a save whose re-embed has not run yet, not corruption.
      const status = compareStoredHash(hashes.stored, hashes.current);
      if (!scopeAll && status !== 'malformed') continue;
      tally(counts, status);
      if (status !== 'ok') console.log(`  job ${id}: ${status}`);
      if (apply && status !== 'ok' && (await markJobForReindex(id, hashes.stored))) marked += 1;
    }
    afterId = ids[ids.length - 1];
  }
  console.log('Jobs (embedding_hash):', Object.fromEntries(counts), apply ? `marked for re-index: ${marked}` : '');
}

async function main(): Promise<void> {
  const host = databaseHost();
  if (!['127.0.0.1', 'localhost'].includes(host) && !confirmed) {
    console.error(`DATABASE_URL points at ${host || 'an unknown host'}, not this machine. Re-run with --yes to check it.`);
    process.exitCode = 1;
    return;
  }
  console.log(`Verifying hashes on ${host} (${scopeAll ? 'all rows' : 'malformed only'}, ${apply ? 'APPLY' : 'read-only'}).`);
  console.log('Malformed before:', await countMalformedHashes());

  await verifyCandidates();
  await verifyJobs();

  const after = await countMalformedHashes();
  console.log('Malformed after:', after);
  if (after.cvExtractions > 0 || after.orphanExtractions > 0) {
    console.log('cv_extractions rows to review by hand: prisma/diagnostics/hash-columns.sql, section 3.');
  }
  if (apply) console.log('Next: pnpm embeddings:backfill rebuilds the hashes cleared above from the original sources.');
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
