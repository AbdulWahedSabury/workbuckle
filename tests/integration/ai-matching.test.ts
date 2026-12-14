import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { getAiMatchingResultsForJob, processAiMatchingBatch } from '@/lib/ai-matching/matching';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, EMBEDDING_MODEL_VERSION, toVectorLiteral } from '@/lib/matching/vector';
import { embeddingSourceHash, sha256Hex } from '@/lib/hashes';
import { RedirectSignal, actAsStoredUser, actAsViewer } from '../setup/integration-mocks';
import { createApplication, createCandidate, createJob, createJobFixtures, resetDatabase } from './helpers';

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

async function matchingFixture() {
  const fixtures = await createJobFixtures();
  const job = await createJob(fixtures, 1, 'Chef de Partie');
  const candidate = await createCandidate('Match');
  const jobHash = embeddingSourceHash(`${EMBEDDING_MODEL}@${EMBEDDING_MODEL_VERSION}`, `job:${job.id}`);
  const cvHash = sha256Hex(`candidate:${candidate.id}`);
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  vector[0] = 1;
  const literal = toVectorLiteral(vector);

  await prisma.jobCategoryTranslation.create({ data: { categoryId: fixtures.category.id, locale: 'en', name: 'Culinary' } });
  await prisma.candidate.update({
    where: { id: candidate.id },
    data: {
      cvUrl: 'https://storage.test.invalid/cv.pdf', cvPath: `test/${candidate.id}.pdf`, cvHash,
      talentProfile: {
        headline: 'Chef', summary: 'Experienced chef', yearsOfExperience: 2,
        skills: ['Cooking'], experience: [{ title: 'Chef de Partie', employer: null, location: null, period: null, highlights: [] }],
        education: [], languages: [], certifications: [],
      },
    },
  });
  await prisma.$executeRaw`UPDATE "jobs" SET "embedding_hash" = ${jobHash} WHERE id = ${job.id}::uuid`;
  await prisma.$executeRaw`
    INSERT INTO "job_embeddings" (id, job_id, model, model_version, embedding, content_hash)
    VALUES (gen_random_uuid(), ${job.id}::uuid, ${EMBEDDING_MODEL}, ${EMBEDDING_MODEL_VERSION}, ${literal}::vector, ${jobHash})`;
  await prisma.$executeRaw`
    INSERT INTO "candidate_embeddings" (id, candidate_id, model, model_version, embedding, content_hash)
    VALUES (gen_random_uuid(), ${candidate.id}::uuid, ${EMBEDDING_MODEL}, ${EMBEDDING_MODEL_VERSION}, ${literal}::vector, ${cvHash})`;
  const skill = await prisma.skill.create({
    data: { name: 'Cooking', slug: 'cooking', normalizedName: 'cooking', category: 'technical' },
  });
  await prisma.jobSkill.create({ data: { jobId: job.id, skillId: skill.id, isRequired: true, importance: 5 } });
  await prisma.candidateSkill.create({ data: { candidateId: candidate.id, skillId: skill.id, proficiency: 'expert', source: 'admin' } });
  await prisma.candidatePosition.create({ data: { candidateId: candidate.id, positionId: fixtures.position.id } });
  await prisma.$executeRaw`
    INSERT INTO "ai_matching_work" (id, entity_type, entity_id, model_version, status, attempts, available_at, created_at, updated_at)
    VALUES (gen_random_uuid(), 'job', ${job.id}::uuid, 'weighted-v1', 'PENDING', 0, now(), now(), now())
    ON CONFLICT (entity_type, entity_id, model_version) DO UPDATE SET status = 'PENDING', available_at = now() - interval '1 second'`;
  return { job, candidate, fixtures };
}

async function redirected(action: () => Promise<unknown>) {
  try { await action(); return null; }
  catch (error) { if (error instanceof RedirectSignal) return error.url; throw error; }
}

describe('AI candidate/job matching worker', () => {
  it('batch scores a pair, validates components, and upserts idempotently', async () => {
    const { job, candidate } = await matchingFixture();
    expect(await processAiMatchingBatch(10)).toMatchObject({ failed: 0 });
    const first = await prisma.aiMatchingResult.findUniqueOrThrow({
      where: { candidateId_jobId_modelVersion: { candidateId: candidate.id, jobId: job.id, modelVersion: 'weighted-v1' } },
    });
    expect(first).toMatchObject({ candidateCvHash: expect.any(String), jobEmbeddingHash: expect.any(String) });
    for (const score of [first.overallScore, first.skillScore, first.experienceScore, first.semanticScore]) {
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    }
    await expect(prisma.aiMatchingResult.update({ where: { id: first.id }, data: { overallScore: 101 } }))
      .rejects.toThrow('ai_matching_results_overall_score_check');
    await processAiMatchingBatch(10);
    expect(await prisma.aiMatchingResult.count({ where: { candidateId: candidate.id, jobId: job.id, modelVersion: 'weighted-v1' } })).toBe(1);
  });

  it('does not return results after candidate CV content changes', async () => {
    const { job, candidate } = await matchingFixture();
    await processAiMatchingBatch(10);
    actAsViewer(crypto.randomUUID());
    expect(await getAiMatchingResultsForJob(job.id)).toHaveLength(1);
    await prisma.candidate.update({ where: { id: candidate.id }, data: { cvHash: sha256Hex('replacement CV') } });
    expect(await getAiMatchingResultsForJob(job.id)).toHaveLength(0);
    expect(await prisma.aiMatchingResult.findFirst({ where: { jobId: job.id } })).toMatchObject({ invalidatedAt: expect.any(Date) });
  });

  it('invalidates results when the job source changes', async () => {
    const { job } = await matchingFixture();
    await processAiMatchingBatch(10);
    actAsViewer(crypto.randomUUID());
    expect(await getAiMatchingResultsForJob(job.id)).toHaveLength(1);
    await prisma.job.update({ where: { id: job.id }, data: { title: 'Updated job', embeddingHash: null } });
    expect(await getAiMatchingResultsForJob(job.id)).toHaveLength(0);
  });

  it('filters candidates already in the application pipeline and jobs that are closed', async () => {
    const first = await matchingFixture();
    await createApplication(first.candidate.id, first.job.id);
    await processAiMatchingBatch(10);
    expect(await prisma.aiMatchingResult.count({ where: { jobId: first.job.id } })).toBe(0);

    await resetDatabase();
    const second = await matchingFixture();
    await prisma.job.update({ where: { id: second.job.id }, data: { status: 'closed' } });
    await processAiMatchingBatch(10);
    expect(await prisma.aiMatchingResult.count({ where: { jobId: second.job.id } })).toBe(0);
  });

  it('blocks client users from the private talent-pool matching results', async () => {
    const { job, fixtures } = await matchingFixture();
    const employer = await prisma.user.create({ data: { email: 'tenant-matcher@test.local', role: 'EMPLOYER', clientId: fixtures.client.id } });
    await actAsStoredUser(employer.id);
    expect(await redirected(() => getAiMatchingResultsForJob(job.id))).toBe('/admin');
  });
});
