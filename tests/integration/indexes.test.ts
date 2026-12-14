// Index strategy (prisma/INDEX_STRATEGY.md): the indexes exist and are valid, the partial
// predicates still match the code that relies on them, every foreign key is indexed, the
// planner can use each index for the query shape it serves, and the query rewrites that
// came with them return the same rows as before.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { listApplications, listJobs, listPeople } from '@/lib/admin/queries';
import { DEFAULT_PAGE_SIZE } from '@/lib/admin/list-params';
import { prisma } from '@/lib/prisma';
import { ACTIVE_APPLICATION_STATUSES } from '@/schemas/AdminSchemas';
import { createApplication, createCandidate, createJob, createJobFixtures, resetDatabase } from './helpers';

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

const page1 = { q: '', page: 1, sort: null, pageSize: DEFAULT_PAGE_SIZE } as const;

const ADDED = [
  'jobs_status_created_at_idx',
  'jobs_updated_at_idx',
  'candidates_status_created_at_idx',
  'candidates_talent_pool_idx',
  'job_applications_busy_candidate_idx',
  'candidates_cv_path_idx',
  'job_applications_cv_path_idx',
  'candidates_first_name_trgm_idx',
  'candidates_last_name_trgm_idx',
  'candidates_email_trgm_idx',
  'candidates_phone_trgm_idx',
];
/** Superseded by a composite index with the same leading column. */
const REMOVED = ['jobs_status_idx', 'candidates_status_idx'];

type PlanNode = { 'Index Name'?: string; Plans?: PlanNode[] };

function indexNames(node: PlanNode): string[] {
  return [...(node['Index Name'] ? [node['Index Name']] : []), ...(node.Plans ?? []).flatMap(indexNames)];
}

/**
 * Indexes the planner picks for `sql` when a sequential scan is ruled out, i.e. which
 * indexes are usable for that exact query and its parameters. On the tiny test tables it
 * would otherwise always choose a sequential scan, which says nothing about usability.
 */
async function usableIndexes(sql: string, ...params: unknown[]): Promise<string[]> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
    const [row] = await tx.$queryRawUnsafe<{ 'QUERY PLAN': { Plan: PlanNode }[] }[]>(
      `EXPLAIN (FORMAT JSON) ${sql}`,
      ...params,
    );
    return indexNames(row['QUERY PLAN'][0].Plan);
  });
}

describe('index strategy: catalog', () => {
  it('every added index exists and is valid; the superseded ones are gone', async () => {
    const rows = await prisma.$queryRaw<{ name: string; valid: boolean }[]>`
      SELECT c.relname AS name, i.indisvalid AND i.indisready AS valid
      FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
      WHERE c.relnamespace = 'public'::regnamespace`;
    const valid = new Map(rows.map((r) => [r.name, r.valid]));
    for (const name of ADDED) expect([name, valid.get(name)]).toEqual([name, true]);
    for (const name of REMOVED) expect(valid.has(name)).toBe(false);
  });

  it('the busy partial index covers exactly ACTIVE_APPLICATION_STATUSES plus hired', async () => {
    const [row] = await prisma.$queryRaw<{ predicate: string }[]>`
      SELECT pg_get_expr(i.indpred, i.indrelid) AS predicate
      FROM pg_index i WHERE i.indexrelid = 'job_applications_busy_candidate_idx'::regclass`;
    const inPredicate = [...row.predicate.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
    expect(inPredicate).toEqual([...ACTIVE_APPLICATION_STATUSES, 'hired'].sort());
  });

  it('every foreign key has an index whose leading columns are the key', async () => {
    const unindexed = await prisma.$queryRaw<{ constraint: string }[]>`
      SELECT c.conname AS constraint
      FROM pg_constraint c
      WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i
          WHERE i.indrelid = c.conrelid
            AND (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey
            AND (i.indkey::int2[])[0:cardinality(c.conkey) - 1] <@ c.conkey)`;
    expect(unindexed).toEqual([]);
  });
});

describe('index strategy: usable for the queries they serve', () => {
  const busy = [...ACTIVE_APPLICATION_STATUSES, 'hired'];

  it('talent pool list and count: status + created_at, and the busy anti-join', async () => {
    const used = await usableIndexes(
      `SELECT c.id FROM candidates c
       WHERE c.status = $1 AND NOT EXISTS (
         SELECT 1 FROM job_applications t0 WHERE t0.status IN ($2, $3, $4, $5, $6, $7) AND t0.candidate_id = c.id)
       ORDER BY c.created_at DESC, c.id LIMIT 20`,
      'open',
      ...busy,
    );
    expect(used).toContain('candidates_status_created_at_idx');
    expect(used).toContain('job_applications_busy_candidate_idx');
  });

  it('matching: the busy anti-join with the status list bound as an array parameter', async () => {
    const used = await usableIndexes(
      `SELECT 1 FROM job_applications a WHERE a.candidate_id = $1::uuid AND a.status = ANY($2::text[])`,
      crypto.randomUUID(),
      busy,
    );
    expect(used).toEqual(['job_applications_busy_candidate_idx']);
  });

  it('public talent pool: the partial talent_profile_at index', async () => {
    const used = await usableIndexes(
      `SELECT id FROM candidates WHERE status = $1 AND talent_profile IS NOT NULL ORDER BY talent_profile_at DESC LIMIT 12`,
      'open',
    );
    expect(used).toEqual(['candidates_talent_pool_idx']);
  });

  it('admin people search: trigram indexes for ILIKE / LIKE with a bound search term', async () => {
    const used = await usableIndexes(
      `SELECT id FROM candidates
       WHERE first_name ILIKE ('%' || $1 || '%') OR last_name ILIKE ('%' || $1 || '%')
          OR email ILIKE ('%' || $1 || '%') OR phone LIKE ('%' || $1 || '%')`,
      'maria',
    );
    expect(used.sort()).toEqual([
      'candidates_email_trgm_idx',
      'candidates_first_name_trgm_idx',
      'candidates_last_name_trgm_idx',
      'candidates_phone_trgm_idx',
    ]);
  });

  it('CV clean-up: cv_path lookups on both tables', async () => {
    expect(await usableIndexes(`SELECT cv_path FROM candidates WHERE cv_path IN ($1, $2)`, 'a.pdf', 'b.pdf')).toEqual([
      'candidates_cv_path_idx',
    ]);
    expect(await usableIndexes(`SELECT cv_path FROM job_applications WHERE cv_path IN ($1)`, 'a.pdf')).toEqual([
      'job_applications_cv_path_idx',
    ]);
  });

  it('public /jobs list: status + created_at', async () => {
    const used = await usableIndexes(
      `SELECT id FROM jobs WHERE status = $1 ORDER BY created_at DESC, id LIMIT 20`,
      'published',
    );
    expect(used).toEqual(['jobs_status_created_at_idx']);
  });
});

describe('query rewrites return the same rows', () => {
  it('people list: application count per person, every status, without the _count include', async () => {
    const f = await createJobFixtures();
    const [jobA, jobB, jobC] = await Promise.all([createJob(f, 1), createJob(f, 1), createJob(f, 1)]);
    const [two] = await Promise.all([createCandidate('Twice'), createCandidate('Never')]);
    const [a, b] = await Promise.all([createApplication(two.id, jobA.id), createApplication(two.id, jobB.id)]);
    // Rejected applications leave the person in the pool, and still count.
    await prisma.jobApplication.updateMany({ where: { id: { in: [a.id, b.id] } }, data: { status: 'rejected' } });
    const busyPerson = await createCandidate('Busy');
    await createApplication(busyPerson.id, jobC.id); // pending: not in the pool

    const { rows } = await listPeople(page1);
    const counts = Object.fromEntries(rows.map((r) => [r.firstName, r._count.applications]));
    expect(counts).toEqual({ Twice: 2, Never: 0 });
    expect(rows.find((r) => r.firstName === 'Twice')?.applications).toHaveLength(1); // latest only
  });

  it('jobs list: the application total counts every status, as the _count include did', async () => {
    const f = await createJobFixtures();
    const job = await createJob(f, 3);
    const [x, y, z] = await Promise.all([createCandidate('Jx'), createCandidate('Jy'), createCandidate('Jz')]);
    const apps = await Promise.all([x, y, z].map((p) => createApplication(p.id, job.id)));
    await prisma.jobApplication.update({ where: { id: apps[0].id }, data: { status: 'rejected' } });
    await prisma.jobApplication.update({ where: { id: apps[1].id }, data: { status: 'cancelled' } });
    const empty = await createJob(f, 1);

    const { rows } = await listJobs(page1);
    const totals = Object.fromEntries(rows.map((r) => [r.id, r._count.applications]));
    expect(totals).toEqual({ [job.id]: 3, [empty.id]: 0 });
  });

  it('applications search: last name matches, and a row matching person and job appears once', async () => {
    const f = await createJobFixtures();
    const job = await createJob(f, 1, 'Pastry Chef');
    const person = await prisma.candidate.create({
      data: { firstName: 'Nora', lastName: 'Chefalo', phone: '+357 99 111111', email: 'nora@candidate.test' },
    });
    const app = await createApplication(person.id, job.id);
    const ids = async (q: string) => (await listApplications({ ...page1, q })).rows.map((r) => r.id);

    expect(await ids('chefalo')).toEqual([app.id]); // last name only
    expect(await ids('chef')).toEqual([app.id]); // last name and job title: one row, not two
    expect((await listApplications({ ...page1, q: 'chef' })).total).toBe(1);
    expect(await ids('nomatch')).toEqual([]);
  });
});
