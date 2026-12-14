// Database-level integrity rules (prisma/CONSTRAINTS.md): case-insensitive email
// uniqueness for logins and candidates, including concurrent registrations, plus
// the CHECK constraints on job capacity and on job, application and interview statuses.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { createUser } from '@/lib/admin/actions/users';
import { submitPublicApplication } from '@/lib/jobs/submit-application';
import { APPLICATION_STATUSES, INTERVIEW_STATUSES, JOB_STATUSES } from '@/schemas/AdminSchemas';
import { RedirectSignal } from '../setup/integration-mocks';
import {
  applyForm,
  createApplication,
  createCandidate,
  createJob,
  createJobFixtures,
  requestHeaders,
  resetDatabase,
} from './helpers';

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

/** The action's result, or the path it redirected to (createUser redirects on success). */
async function run<T>(action: () => Promise<T>): Promise<T | string> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof RedirectSignal) return error.url;
    throw error;
  }
}

function userForm(email: string) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ email, name: 'Panel User', role: 'VIEWER', password: 'a-long-password-1' })) {
    form.set(key, value);
  }
  return form;
}

const DUPLICATE_EMAIL = { errors: { email: ['A user with this email already exists.'] } };

/** Expects the database, not the app, to refuse the statement with this constraint. */
async function expectViolation(statement: Promise<unknown>, constraint: string) {
  await expect(statement).rejects.toThrow(constraint);
}

describe('panel user registration: one login per email, any case', () => {
  it('refuses the same email in a different case and keeps one user', async () => {
    expect(await run(() => createUser({}, userForm('dana@agency.test')))).toBe('/admin/users');

    const again = await run(() => createUser({}, userForm('  Dana@Agency.TEST ')));
    expect(again).toMatchObject(DUPLICATE_EMAIL);

    const users = await prisma.user.findMany({ where: { email: { contains: 'dana', mode: 'insensitive' } } });
    expect(users.map((u) => u.email)).toEqual(['dana@agency.test']);
  });

  it('concurrent registrations of one email: exactly one succeeds, the rest get the duplicate error', async () => {
    const spellings = ['race@agency.test', 'RACE@agency.test', 'Race@Agency.Test', ' race@AGENCY.test', 'race@agency.TEST'];
    const results = await Promise.all(spellings.map((email) => run(() => createUser({}, userForm(email)))));

    expect(results.filter((r) => r === '/admin/users')).toHaveLength(1);
    const refused = results.filter((r) => r !== '/admin/users');
    expect(refused).toHaveLength(spellings.length - 1);
    for (const result of refused) expect(result).toMatchObject(DUPLICATE_EMAIL);

    expect(await prisma.user.count({ where: { email: 'race@agency.test' } })).toBe(1);
    expect(await prisma.user.count({ where: { email: { equals: 'race@agency.test', mode: 'insensitive' } } })).toBe(1);
  });

  it('the database refuses an email that is not lower-case and trimmed, whoever writes it', async () => {
    await expectViolation(
      prisma.$executeRaw`INSERT INTO "users" ("id", "email", "updated_at") VALUES (gen_random_uuid(), ${'Mixed@Case.test'}, now())`,
      'users_email_normalized_check',
    );
    await expectViolation(
      prisma.$executeRaw`INSERT INTO "users" ("id", "email", "updated_at") VALUES (gen_random_uuid(), ${' padded@case.test'}, now())`,
      'users_email_normalized_check',
    );
    const user = await prisma.user.create({ data: { email: 'lower@case.test' } });
    await expectViolation(
      prisma.$executeRaw`UPDATE "users" SET "email" = ${'Lower@Case.test'} WHERE "id" = ${user.id}::uuid`,
      'users_email_normalized_check',
    );
  });
});

describe('candidate registration: one person per email, any case', () => {
  it('concurrent public applications with one email in different cases create one person and one application', async () => {
    const f = await createJobFixtures();
    const job = await createJob(f, 3);
    const spellings = ['sam@applicant.test', 'SAM@applicant.test', 'Sam@Applicant.Test', 'sam@APPLICANT.TEST'];

    const results = await Promise.all(
      spellings.map((email) => submitPublicApplication(job.id, applyForm(email, 'Sam'), requestHeaders())),
    );

    // Every racer sees success: the form never reveals whether an email already applied.
    expect(results).toEqual(spellings.map(() => ({ ok: true })));
    const people = await prisma.candidate.findMany({ where: { email: { equals: 'sam@applicant.test', mode: 'insensitive' } } });
    expect(people.map((p) => p.email)).toEqual(['sam@applicant.test']);
    expect(await prisma.jobApplication.count({ where: { candidateId: people[0].id } })).toBe(1);
  });

  it('a returning applicant in another case joins the existing person', async () => {
    const f = await createJobFixtures();
    const [first, second] = await Promise.all([createJob(f, 1), createJob(f, 1)]);

    expect(await submitPublicApplication(first.id, applyForm('lee@applicant.test', 'Lee'), requestHeaders())).toEqual({ ok: true });
    expect(await submitPublicApplication(second.id, applyForm('LEE@Applicant.test', 'Lee'), requestHeaders())).toEqual({ ok: true });

    const people = await prisma.candidate.findMany({ include: { applications: true } });
    expect(people).toHaveLength(1);
    expect(people[0].applications.map((a) => a.jobId).sort()).toEqual([first.id, second.id].sort());
  });

  it('the database refuses a candidate email that is not lower-case and trimmed', async () => {
    await expectViolation(
      prisma.candidate.create({ data: { firstName: 'Up', lastName: 'Case', phone: '+357 99 000000', email: 'Up.Case@candidate.test' } }),
      'candidates_email_normalized_check',
    );
  });
});

describe('job position counts', () => {
  it('refuses zero openings, negative fills and more filled than total', async () => {
    const f = await createJobFixtures();
    const job = await createJob(f, 2);

    await expectViolation(prisma.$executeRaw`UPDATE "jobs" SET "total_positions" = 0 WHERE "id" = ${job.id}::uuid`, 'jobs_positions_check');
    await expectViolation(prisma.$executeRaw`UPDATE "jobs" SET "filled_positions" = -1 WHERE "id" = ${job.id}::uuid`, 'jobs_positions_check');
    await expectViolation(prisma.$executeRaw`UPDATE "jobs" SET "filled_positions" = 3 WHERE "id" = ${job.id}::uuid`, 'jobs_positions_check');

    // The boundary is allowed: a fully filled job.
    await prisma.$executeRaw`UPDATE "jobs" SET "filled_positions" = 2 WHERE "id" = ${job.id}::uuid`;
    expect((await prisma.job.findUniqueOrThrow({ where: { id: job.id } })).filledPositions).toBe(2);
  });
});

describe('statuses', () => {
  it('accepts every job status the app uses and refuses anything else', async () => {
    const f = await createJobFixtures();
    const job = await createJob(f, 1);
    for (const status of JOB_STATUSES) {
      await prisma.job.update({ where: { id: job.id }, data: { status } });
    }
    await expectViolation(prisma.$executeRaw`UPDATE "jobs" SET "status" = ${'Published'} WHERE "id" = ${job.id}::uuid`, 'jobs_status_check');
    await expectViolation(prisma.$executeRaw`UPDATE "jobs" SET "status" = ${'archived'} WHERE "id" = ${job.id}::uuid`, 'jobs_status_check');
  });

  it('accepts every application and interview status the app uses and refuses anything else', async () => {
    const f = await createJobFixtures();
    const job = await createJob(f, 1);
    const person = await createCandidate('Stat');
    const app = await createApplication(person.id, job.id);

    for (const status of APPLICATION_STATUSES) {
      await prisma.jobApplication.update({ where: { id: app.id }, data: { status } });
    }
    for (const interviewStatus of INTERVIEW_STATUSES) {
      await prisma.jobApplication.update({ where: { id: app.id }, data: { interviewStatus } });
    }
    // Legacy spellings replaced by migration 20261111130000 must not come back.
    for (const legacy of ['Review', 'Short list', 'shortlist']) {
      await expectViolation(
        prisma.$executeRaw`UPDATE "job_applications" SET "status" = ${legacy} WHERE "id" = ${app.id}`,
        'job_applications_status_check',
      );
    }
    await expectViolation(
      prisma.$executeRaw`UPDATE "job_applications" SET "interview_status" = ${'done'} WHERE "id" = ${app.id}`,
      'job_applications_interview_status_check',
    );
  });
});

describe('constraints are in place and validated', () => {
  it('every CHECK from prisma/CONSTRAINTS.md exists and covers existing rows', async () => {
    const rows = await prisma.$queryRaw<{ name: string; validated: boolean }[]>`
      SELECT conname AS name, convalidated AS validated FROM pg_constraint
      WHERE connamespace = 'public'::regnamespace AND contype = 'c' ORDER BY conname`;
    expect(rows).toEqual(
      [
        'ai_matching_backfill_id_check',
        'ai_matching_results_experience_score_check',
        'ai_matching_results_explanation_object_check',
        'ai_matching_results_model_version_check',
        'ai_matching_results_overall_score_check',
        'ai_matching_results_semantic_score_check',
        'ai_matching_results_skill_score_check',
        'ai_matching_work_attempts_check',
        'ai_matching_work_entity_type_check',
        'ai_matching_work_model_version_check',
        'candidate_skills_proficiency_check',
        'candidate_skills_source_check',
        'candidate_skills_years_experience_check',
        'candidates_cv_hash_format_check',
        'candidates_email_normalized_check',
        'cv_extractions_file_hash_format_check',
        'embedding_work_attempts_check',
        'embedding_work_type_check',
        'job_applications_interview_status_check',
        'job_applications_status_check',
        'job_skills_importance_check',
        'jobs_embedding_hash_format_check',
        'jobs_positions_check',
        'jobs_salary_amount_context_check',
        'jobs_salary_currency_check',
        'jobs_salary_negotiable_check',
        'jobs_salary_period_check',
        'jobs_salary_range_check',
        'jobs_salary_shape_check',
        'jobs_status_check',
        'outbox_events_attempts_check',
        'outbox_events_payload_object_check',
        'outbox_events_type_check',
        'public_match_requests_result_object_check',
        'public_match_requests_status_check',
        'skill_aliases_normalized_check',
        'skill_translations_name_check',
        'skill_translations_normalized_name_check',
        'skills_category_check',
        'skills_name_check',
        'skills_normalized_name_check',
        'users_email_normalized_check',
      ].map((name) => ({ name, validated: true })),
    );
  });
});
