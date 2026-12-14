// Hash columns (VARCHAR(64) + format CHECKs), the hash verification used by
// scripts/verify-hashes.ts, and the structured salary columns (prisma/CONSTRAINTS.md).
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { sha256Hex } from '@/lib/hashes';
import {
  candidateHashPage,
  checkCandidateHash,
  countMalformedHashes,
  markCandidateForReindex,
  markJobForReindex,
  type CandidateHashRow,
} from '@/lib/integrity/hash-audit';
import { createCandidate, createJob, createJobFixtures, resetDatabase } from './helpers';

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

const FILE = new TextEncoder().encode('%PDF-1.7 a CV');
const FILE_HASH = sha256Hex(FILE);
const CV_PATH = 'cvs/person.pdf';
const CV_URL = 'https://storage.test.invalid/cv.pdf';

async function columnType(table: string, column: string): Promise<string> {
  const [row] = await prisma.$queryRaw<{ type: string }[]>`
    SELECT format_type(a.atttypid, a.atttypmod) AS type
    FROM pg_attribute a
    WHERE a.attrelid = ${table}::regclass AND a.attname = ${column} AND NOT a.attisdropped`;
  return row.type;
}

async function candidateWithCv(cvHash: string | null) {
  const person = await createCandidate();
  await prisma.$executeRaw`
    UPDATE "candidates" SET "cv_path" = ${CV_PATH}, "cv_url" = ${CV_URL}, "cv_hash" = ${cvHash}, "embedded_at" = now()
    WHERE "id" = ${person.id}::uuid`;
  const row: CandidateHashRow = { id: person.id, cvHash, cvPath: CV_PATH, cvUrl: CV_URL };
  return row;
}

const readsFile = async () => FILE;

describe('hash column types', () => {
  it('stores every SHA-256 column as VARCHAR(64), never CHAR', async () => {
    expect(await columnType('candidates', 'cv_hash')).toBe('character varying(64)');
    expect(await columnType('jobs', 'embedding_hash')).toBe('character varying(64)');
    expect(await columnType('cv_extractions', 'file_hash')).toBe('character varying(64)');
  });

  it('keeps cv_extractions keyed by file_hash and candidates indexed by cv_hash', async () => {
    const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE indexname IN ('cv_extractions_pkey', 'candidates_cv_hash_idx') ORDER BY 1`;
    expect(indexes.map((i) => i.indexname)).toEqual(['candidates_cv_hash_idx', 'cv_extractions_pkey']);
  });

  it('stores a hash exactly as written: no padding added', async () => {
    const row = await candidateWithCv(FILE_HASH);
    const [stored] = await prisma.$queryRaw<{ cv_hash: string; length: number }[]>`
      SELECT "cv_hash", length("cv_hash") AS length FROM "candidates" WHERE "id" = ${row.id}::uuid`;
    expect(stored).toEqual({ cv_hash: FILE_HASH, length: 64 });
  });
});

describe('hash format CHECKs', () => {
  const BAD = [
    ['truncated', FILE_HASH.slice(0, 63)],
    ['a single character', FILE_HASH.slice(0, 1)],
    ['upper case', FILE_HASH.toUpperCase()],
    ['blank-padded', `${FILE_HASH.slice(0, 60)}    `],
  ] as const;

  it.each(BAD)('candidates.cv_hash refuses a %s hash', async (_label, value) => {
    const person = await createCandidate();
    await expect(
      prisma.candidate.update({ where: { id: person.id }, data: { cvHash: value } }),
    ).rejects.toThrow('candidates_cv_hash_format_check');
  });

  it.each(BAD)('cv_extractions.file_hash refuses a %s hash', async (_label, value) => {
    await expect(
      prisma.cvExtraction.create({ data: { fileHash: value, version: 'v1', profile: {} } }),
    ).rejects.toThrow('cv_extractions_file_hash_format_check');
  });

  it.each(BAD)('jobs.embedding_hash refuses a %s hash', async (_label, value) => {
    const job = await createJob(await createJobFixtures(), 1);
    await expect(
      prisma.job.update({ where: { id: job.id }, data: { embeddingHash: value } }),
    ).rejects.toThrow('jobs_embedding_hash_format_check');
  });

  it('accepts real hashes and NULL', async () => {
    const job = await createJob(await createJobFixtures(), 1);
    await prisma.job.update({ where: { id: job.id }, data: { embeddingHash: sha256Hex('model\ntext') } });
    await prisma.job.update({ where: { id: job.id }, data: { embeddingHash: null } });
    await prisma.cvExtraction.create({ data: { fileHash: FILE_HASH, version: 'v1', profile: {} } });
    await candidateWithCv(FILE_HASH);
    expect(await countMalformedHashes()).toEqual({ candidates: 0, jobs: 0, cvExtractions: 0, orphanExtractions: 0 });
  });

  it('every format CHECK is validated, not only enforced on new writes', async () => {
    const rows = await prisma.$queryRaw<{ conname: string; convalidated: boolean }[]>`
      SELECT conname, convalidated FROM pg_constraint WHERE conname LIKE '%hash_format_check' ORDER BY 1`;
    expect(rows).toEqual([
      { conname: 'candidates_cv_hash_format_check', convalidated: true },
      { conname: 'cv_extractions_file_hash_format_check', convalidated: true },
      { conname: 'jobs_embedding_hash_format_check', convalidated: true },
    ]);
  });
});

describe('verifying a CV hash against its file', () => {
  it('ok when the stored hash is the file’s SHA-256', async () => {
    expect(await checkCandidateHash(await candidateWithCv(FILE_HASH), readsFile)).toBe('ok');
  });

  it('mismatch when the stored hash belongs to another file', async () => {
    expect(await checkCandidateHash(await candidateWithCv(sha256Hex('old file')), readsFile)).toBe('mismatch');
  });

  it('missing when the CV was never hashed', async () => {
    expect(await checkCandidateHash(await candidateWithCv(null), readsFile)).toBe('missing');
  });

  it('malformed without downloading, even when the file is gone', async () => {
    let downloads = 0;
    const row: CandidateHashRow = { id: crypto.randomUUID(), cvHash: FILE_HASH.slice(0, 1), cvPath: CV_PATH, cvUrl: CV_URL };
    const status = await checkCandidateHash(row, async () => {
      downloads += 1;
      throw new Error('not found');
    });
    expect(status).toBe('malformed');
    expect(downloads).toBe(0);
  });

  it('unreadable when the download fails, and no-file when there is no CV', async () => {
    const failing = async (): Promise<Uint8Array> => {
      throw new Error('storage down');
    };
    expect(await checkCandidateHash(await candidateWithCv(FILE_HASH), failing)).toBe('unreadable');
    const noCv: CandidateHashRow = { id: crypto.randomUUID(), cvHash: FILE_HASH, cvPath: null, cvUrl: null };
    expect(await checkCandidateHash(noCv, readsFile)).toBe('no-file');
  });
});

describe('marking a wrong hash for re-indexing', () => {
  it('clears cv_hash and embedded_at, keeps the CV, never writes a guessed hash', async () => {
    const row = await candidateWithCv(sha256Hex('old file'));
    expect(await markCandidateForReindex(row)).toBe(true);
    const after = await prisma.candidate.findUniqueOrThrow({
      where: { id: row.id },
      select: { cvHash: true, embeddedAt: true, cvPath: true, cvUrl: true },
    });
    expect(after).toEqual({ cvHash: null, embeddedAt: null, cvPath: CV_PATH, cvUrl: CV_URL });
  });

  it('leaves the row alone when its CV changed after the check', async () => {
    const row = await candidateWithCv(sha256Hex('old file'));
    const newHash = sha256Hex('new upload');
    await prisma.candidate.update({ where: { id: row.id }, data: { cvPath: 'cvs/new.pdf', cvHash: newHash } });
    expect(await markCandidateForReindex(row)).toBe(false);
    const after = await prisma.candidate.findUniqueOrThrow({ where: { id: row.id }, select: { cvHash: true } });
    expect(after.cvHash).toBe(newHash);
  });

  it('clears a job’s embedding hash only while it is still the one checked', async () => {
    const job = await createJob(await createJobFixtures(), 1);
    const stale = sha256Hex('model\nold text');
    await prisma.$executeRaw`UPDATE "jobs" SET "embedding_hash" = ${stale}, "embedded_at" = now() WHERE "id" = ${job.id}::uuid`;

    expect(await markJobForReindex(job.id, sha256Hex('model\nsomething else'))).toBe(false);
    expect(await markJobForReindex(job.id, stale)).toBe(true);

    const after = await prisma.job.findUniqueOrThrow({ where: { id: job.id }, select: { embeddingHash: true, embeddedAt: true } });
    expect(after).toEqual({ embeddingHash: null, embeddedAt: null });
  });

  it('pages through candidates in id order', async () => {
    const rows = await Promise.all([candidateWithCv(FILE_HASH), candidateWithCv(null), candidateWithCv(sha256Hex('x'))]);
    const ids = rows.map((r) => r.id).sort();
    const first = await candidateHashPage(null, 2, false);
    const second = await candidateHashPage(first[first.length - 1].id, 2, false);
    expect([...first, ...second].map((r) => r.id)).toEqual(ids);
    expect(await candidateHashPage(null, 10, true)).toEqual([]);
  });
});

describe('structured salary columns', () => {
  async function setSalary(data: Prisma.JobUpdateInput) {
    const job = await createJob(await createJobFixtures(), 1);
    return prisma.job.update({ where: { id: job.id }, data });
  }

  it('existing jobs keep their text salary, with every structured field empty', async () => {
    const job = await createJob(await createJobFixtures(), 1);
    const row = await prisma.job.findUniqueOrThrow({
      where: { id: job.id },
      select: { salary: true, salaryMin: true, salaryMax: true, salaryCurrency: true, salaryPeriod: true },
    });
    expect(row).toEqual({ salary: '€1,200', salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: null });
  });

  it('stores a range with currency and period, decimals included', async () => {
    const job = await setSalary({ salaryMin: '11.50', salaryMax: '13', salaryCurrency: 'EUR', salaryPeriod: 'hour' });
    expect(job.salaryMin?.toString()).toBe('11.5');
    expect(job.salaryMax?.toString()).toBe('13');
  });

  it.each([
    ['min above max', { salaryMin: 2000, salaryMax: 1500, salaryCurrency: 'EUR', salaryPeriod: 'month' }, 'jobs_salary_range_check'],
    ['a negative amount', { salaryMin: -1, salaryCurrency: 'EUR', salaryPeriod: 'month' }, 'jobs_salary_range_check'],
    ['a lower-case currency', { salaryCurrency: 'eur' }, 'jobs_salary_currency_check'],
    ['an unknown period', { salaryPeriod: 'monthly' }, 'jobs_salary_period_check'],
    ['an amount without currency', { salaryMin: 1200, salaryPeriod: 'month' }, 'jobs_salary_amount_context_check'],
    ['an amount without period', { salaryMax: 1200, salaryCurrency: 'EUR' }, 'jobs_salary_amount_context_check'],
  ] as const)('refuses %s', async (_label, data, constraint) => {
    await expect(setSalary(data)).rejects.toThrow(constraint);
  });
});
