// The optional one-to-one link between a candidate and a user (candidates.user_id):
// what the database refuses, lib/candidates/user-link.ts, and the migrations replayed
// over candidates and applications that existed before them.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteUser } from '@/lib/admin/actions/users';
import { findCandidateByUserId, linkCandidateToUser } from '@/lib/candidates/user-link';
import { submitPublicApplication } from '@/lib/jobs/submit-application';
import { prisma } from '@/lib/prisma';
import { applyForm, createApplication, createCandidate, createJob, createJobFixtures, requestHeaders, resetDatabase } from './helpers';

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

const createLogin = (name: string) => prisma.user.create({ data: { email: `${name}@login.test`, name } });
const ownerOf = async (id: string) => (await prisma.candidate.findUniqueOrThrow({ where: { id } })).userId;

describe('candidate without a user', () => {
  it('allows any number of guests', async () => {
    const guests = [await createCandidate(), await createCandidate()];
    expect(guests.map((g) => g.userId)).toEqual([null, null]);
  });

  it('a public application still creates a guest, even when a login has that email', async () => {
    await createLogin('guest');
    const job = await createJob(await createJobFixtures(), 1);
    const result = await submitPublicApplication(job.id, applyForm('guest@login.test'), requestHeaders());
    expect(result).toMatchObject({ ok: true });

    const person = await prisma.candidate.findUniqueOrThrow({
      where: { email: 'guest@login.test' },
      include: { applications: true },
    });
    expect(person.userId).toBeNull();
    expect(person.applications).toHaveLength(1);
  });
});

describe('candidate with a user', () => {
  it('links a guest, readable from both sides, and keeps it on a repeat', async () => {
    const [user, person] = [await createLogin('ana'), await createCandidate()];
    expect(await findCandidateByUserId(user.id)).toBeNull();

    expect(await linkCandidateToUser(person.id, user.id)).toBe('linked');
    expect(await linkCandidateToUser(person.id, user.id)).toBe('linked');

    expect(await findCandidateByUserId(user.id)).toMatchObject({ id: person.id, userId: user.id, email: person.email });
    const withCandidate = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { candidate: true } });
    expect(withCandidate.candidate?.id).toBe(person.id);
  });

  it('a later application by a linked candidate keeps the link', async () => {
    const [user, person] = [await createLogin('ana'), await createCandidate()];
    await linkCandidateToUser(person.id, user.id);
    const job = await createJob(await createJobFixtures(), 1);
    await submitPublicApplication(job.id, applyForm(person.email), requestHeaders());

    expect(await prisma.jobApplication.count({ where: { candidateId: person.id } })).toBe(1);
    expect(await ownerOf(person.id)).toBe(user.id);
  });

  it('reports an unknown candidate or user and changes nothing', async () => {
    const [user, person] = [await createLogin('ana'), await createCandidate()];
    expect(await linkCandidateToUser(crypto.randomUUID(), user.id)).toBe('candidate_not_found');
    expect(await linkCandidateToUser(person.id, crypto.randomUUID())).toBe('user_not_found');
    expect(await ownerOf(person.id)).toBeNull();
  });

  it('deleting the candidate leaves the user', async () => {
    const [user, person] = [await createLogin('ana'), await createCandidate()];
    await linkCandidateToUser(person.id, user.id);
    await prisma.candidate.delete({ where: { id: person.id } });
    expect(await prisma.user.count({ where: { id: user.id } })).toBe(1);
  });
});

describe('one user, several candidate profiles', () => {
  it('the database refuses a second profile for the same user', async () => {
    const user = await createLogin('ana');
    const profile = (email: string) =>
      prisma.candidate.create({ data: { firstName: 'Ana', lastName: 'Test', phone: '+357 99 000000', email, userId: user.id } });
    await profile('ana1@candidate.test');
    await expect(profile('ana2@candidate.test')).rejects.toMatchObject({ code: 'P2002' });
    expect(await prisma.candidate.count({ where: { userId: user.id } })).toBe(1);
  });

  it('claiming two candidates at once gets exactly one', async () => {
    const [user, a, b] = [await createLogin('ana'), await createCandidate(), await createCandidate()];
    const results = await Promise.all([linkCandidateToUser(a.id, user.id), linkCandidateToUser(b.id, user.id)]);
    expect(results.sort()).toEqual(['linked', 'user_already_has_candidate']);
    expect(await prisma.candidate.count({ where: { userId: user.id } })).toBe(1);
  });
});

describe('two users, one candidate', () => {
  it('the second claim is refused and the first owner stays', async () => {
    const [first, second, person] = [await createLogin('first'), await createLogin('second'), await createCandidate()];
    expect(await linkCandidateToUser(person.id, first.id)).toBe('linked');
    expect(await linkCandidateToUser(person.id, second.id)).toBe('candidate_already_claimed');
    expect(await ownerOf(person.id)).toBe(first.id);
  });

  it('simultaneous claims have exactly one winner', async () => {
    const [first, second, person] = [await createLogin('first'), await createLogin('second'), await createCandidate()];
    const results = await Promise.all([first, second].map((u) => linkCandidateToUser(person.id, u.id)));
    expect([...results].sort()).toEqual(['candidate_already_claimed', 'linked']);
    expect(await ownerOf(person.id)).toBe(results[0] === 'linked' ? first.id : second.id);
  });
});

describe('deleting a user', () => {
  it('is refused by the database and reported by the admin action when they have a candidate', async () => {
    const [user, person] = [await createLogin('ana'), await createCandidate()];
    const job = await createJob(await createJobFixtures(), 1);
    const application = await createApplication(person.id, job.id);
    await linkCandidateToUser(person.id, user.id);

    await expect(prisma.user.delete({ where: { id: user.id } })).rejects.toMatchObject({ code: 'P2003' });
    expect(await deleteUser(user.id)).toEqual({
      error: "This user has a candidate profile, so their account can't be deleted.",
    });

    expect(await ownerOf(person.id)).toBe(user.id);
    expect(await prisma.jobApplication.count({ where: { id: application.id, candidateId: person.id } })).toBe(1);
  });

  it('still works for a user without a candidate', async () => {
    const user = await createLogin('plain');
    expect(await deleteUser(user.id)).toEqual({});
    expect(await prisma.user.count({ where: { id: user.id } })).toBe(0);
  });
});

describe('migration over existing data', () => {
  const SCHEMA = 'candidate_link_replay';
  const MIGRATIONS = path.resolve(__dirname, '../../prisma/migrations');

  const migrationSql = (prefix: string) => {
    const name = readdirSync(MIGRATIONS).find((dir) => dir.startsWith(prefix));
    if (!name) throw new Error(`No migration ${prefix}`);
    return readFileSync(path.join(MIGRATIONS, name, 'migration.sql'), 'utf8');
  };

  /** Copies of the tables as they were before the link, in their own schema, with data. */
  async function seedOldTables(db: Client) {
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}; SET search_path = ${SCHEMA}, public`);
    for (const table of ['users', 'candidates', 'job_applications']) {
      await db.query(`CREATE TABLE ${SCHEMA}.${table} (LIKE public.${table} INCLUDING ALL)`);
    }
    await db.query(`ALTER TABLE ${SCHEMA}.candidates DROP COLUMN user_id`);
    await db.query(`ALTER TABLE ${SCHEMA}.job_applications ADD FOREIGN KEY (candidate_id) REFERENCES ${SCHEMA}.candidates(id) ON DELETE CASCADE`);
    // p1 shares an email with a login: it must stay a guest.
    await db.query(`INSERT INTO users (id, email, updated_at) VALUES (gen_random_uuid(), 'p1@old.test', now())`);
    await db.query(`
      INSERT INTO candidates (id, first_name, last_name, phone, email, cv_url, cv_path, cv_text, cv_hash, embedding, embedded_at, talent_profile, talent_profile_at, updated_at)
      SELECT gen_random_uuid(), 'P' || n, 'Old', '+357 99 000000', 'p' || n || '@old.test', 'https://storage.test.invalid/' || n, 'cvs/' || n,
             'text ' || n, repeat('a', 64), array_fill(n::real, ARRAY[384])::vector, now(), jsonb_build_object('headline', n), now(), now()
      FROM generate_series(1, 3) n`);
    await db.query(`
      INSERT INTO job_applications (id, candidate_id, job_id, cv_url, updated_at)
      SELECT 'app-' || c.email || k, c.id, gen_random_uuid(), 'https://storage.test.invalid/cv', now()
      FROM candidates c, generate_series(1, 2) k`);
  }

  const snapshot = async (db: Client) => ({
    users: (await db.query('SELECT to_jsonb(u) AS row FROM users u ORDER BY id')).rows,
    candidates: (await db.query(`SELECT to_jsonb(c) - 'user_id' AS row FROM candidates c ORDER BY id`)).rows,
    applications: (await db.query('SELECT to_jsonb(a) AS row FROM job_applications a ORDER BY id')).rows,
  });

  it('keeps every candidate, CV, vector, profile and application, and links nobody', async () => {
    const db = new Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    try {
      await seedOldTables(db);
      const before = await snapshot(db);
      expect(before.candidates).toHaveLength(3);
      expect(before.applications).toHaveLength(6);

      for (const step of ['20261214160000', '20261214160100', '20261214160200']) await db.query(migrationSql(step));

      expect(await snapshot(db)).toEqual(before);
      expect((await db.query('SELECT 1 FROM candidates WHERE user_id IS NOT NULL')).rowCount).toBe(0);
      const { rows } = await db.query(
        `SELECT convalidated, confdeltype FROM pg_constraint
         WHERE conname = 'candidates_user_id_fkey' AND conrelid = '${SCHEMA}.candidates'::regclass`,
      );
      expect(rows).toEqual([{ convalidated: true, confdeltype: 'r' }]);
    } finally {
      await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
      await db.end();
    }
  });
});
