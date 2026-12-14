import 'server-only';
import { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { requireView } from '@/lib/admin/auth';
import { isUuid } from '@/lib/utils';
import { ACTIVE_APPLICATION_STATUSES } from '@/schemas/AdminSchemas';
import { talentProfileSchema } from '@/schemas/TalentProfileSchema';
import { rankCandidatesForJob } from '@/lib/skills/matching';
import { EMBEDDING_MODEL, EMBEDDING_MODEL_VERSION } from '@/lib/matching/vector';
import { AI_MATCHING_MODEL_VERSION, isValidScore, scoreCandidateJob, type MatchSkill } from './scoring';

const PAIR_LIMIT = 250;
const BUSY = [...ACTIVE_APPLICATION_STATUSES, 'hired'];

type WorkItem = { id: string; entityType: 'candidate' | 'job'; entityId: string; attempts: number };
type Pair = { candidateId: string; jobId: string };

/** Gradually queue published jobs for the initial population; repeated calls are idempotent. */
export async function enqueueInitialAiMatchingJobs(batchSize = 100): Promise<number> {
  const limit = Math.min(500, Math.max(1, Math.trunc(batchSize)));
  const [cursor] = await prisma.$queryRaw<{ lastId: string | null; isComplete: boolean }[]>`
    SELECT last_id AS "lastId", is_complete AS "isComplete" FROM "ai_matching_backfill" WHERE id = 'jobs'`;
  if (!cursor || cursor.isComplete) return 0;

  const jobs = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id::text AS id FROM "jobs"
    WHERE status = 'published' AND filled_positions < total_positions
      AND (${cursor.lastId}::uuid IS NULL OR id > ${cursor.lastId}::uuid)
    ORDER BY id LIMIT ${limit}`;
  const lastId = jobs.at(-1)?.id ?? cursor.lastId;
  const isComplete = jobs.length < limit;
  await prisma.$transaction(async (tx) => {
    if (jobs.length) {
      await tx.$executeRaw`
        INSERT INTO "ai_matching_work" (id, entity_type, entity_id, model_version, status, attempts, available_at, created_at, updated_at)
        SELECT gen_random_uuid(), 'job', id, ${AI_MATCHING_MODEL_VERSION}, 'PENDING', 0, now(), now(), now()
        FROM "jobs" WHERE id = ANY(${jobs.map((job) => job.id)}::uuid[])
        ON CONFLICT (entity_type, entity_id, model_version) DO NOTHING`;
    }
    await tx.$executeRaw`
      UPDATE "ai_matching_backfill" SET last_id = ${lastId}::uuid, is_complete = ${isComplete}, updated_at = now()
      WHERE id = 'jobs' AND last_id IS NOT DISTINCT FROM ${cursor.lastId}::uuid`;
  });
  return jobs.length;
}

/** Claim a bounded batch with SKIP LOCKED so multiple workers can run safely. */
async function claimAiMatchingWork(limit: number): Promise<WorkItem[]> {
  return prisma.$queryRaw<WorkItem[]>`
    WITH next AS (
      SELECT id FROM "ai_matching_work"
      WHERE ((status IN ('PENDING', 'FAILED') AND available_at <= now())
          OR (status = 'PROCESSING' AND started_at < now() - interval '30 minutes'))
      ORDER BY available_at, created_at
      FOR UPDATE SKIP LOCKED LIMIT ${limit}
    )
    UPDATE "ai_matching_work" w SET status = 'PROCESSING', started_at = now(), attempts = w.attempts + 1, updated_at = now()
    FROM next WHERE w.id = next.id
    RETURNING w.id, w.entity_type AS "entityType", w.entity_id::text AS "entityId", w.attempts`;
}

/** Process a bounded queue batch; safe to run from a cron worker or after a save. */
export async function processAiMatchingBatch(batchSize = 5): Promise<{ processed: number; failed: number }> {
  const limit = Math.min(25, Math.max(1, Math.trunc(batchSize)));
  const work = await claimAiMatchingWork(limit);
  let failed = 0;
  for (const item of work) {
    try {
      const pairs = item.entityType === 'job'
        ? await candidatePairsForJob(item.entityId)
        : await jobPairsForCandidate(item.entityId);
      if (pairs.length) await computeAndStore(pairs);
      await prisma.$executeRaw`
        UPDATE "ai_matching_work" SET status = 'COMPLETE', started_at = NULL, last_error = NULL, updated_at = now()
        WHERE id = ${item.id}::uuid`;
    } catch {
      failed += 1;
      await prisma.$executeRaw`
        UPDATE "ai_matching_work" SET status = 'FAILED', started_at = NULL, last_error = 'Matching batch failed',
          available_at = now() + LEAST(interval '1 day', interval '5 minutes' * power(2, LEAST(attempts, 8))), updated_at = now()
        WHERE id = ${item.id}::uuid`;
      console.error(`AI matching work ${item.id} failed; retry scheduled.`);
    }
  }
  return { processed: work.length, failed };
}

async function candidatePairsForJob(jobId: string): Promise<Pair[]> {
  const [job] = await prisma.$queryRaw<{ id: string; hasVector: boolean }[]>`
    SELECT j.id::text AS id, EXISTS (
      SELECT 1 FROM "job_embeddings" e WHERE e.job_id = j.id AND e.model = ${EMBEDDING_MODEL}
        AND e.model_version = ${EMBEDDING_MODEL_VERSION} AND e.content_hash = j.embedding_hash
    ) AS "hasVector" FROM "jobs" j
    WHERE j.id = ${jobId}::uuid AND j.status = 'published' AND j.filled_positions < j.total_positions`;
  if (!job?.hasVector) return [];

  const [semantic, skills, positions] = await Promise.all([
    prisma.$queryRaw<{ candidateId: string }[]>`
      SELECT e.candidate_id::text AS "candidateId"
      FROM "candidate_embeddings" e
      JOIN "candidates" c ON c.id = e.candidate_id AND c.status = 'open' AND e.content_hash = c.cv_hash
      JOIN "job_embeddings" je ON je.job_id = ${jobId}::uuid AND je.model = ${EMBEDDING_MODEL}
        AND je.model_version = ${EMBEDDING_MODEL_VERSION} AND je.content_hash = (SELECT embedding_hash FROM jobs WHERE id = je.job_id)
      WHERE e.model = ${EMBEDDING_MODEL} AND e.model_version = ${EMBEDDING_MODEL_VERSION}
        AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.candidate_id = c.id AND a.job_id = ${jobId}::uuid)
        AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.candidate_id = c.id AND a.status = ANY(${BUSY}::text[]))
      ORDER BY e.embedding <=> je.embedding LIMIT ${PAIR_LIMIT}`,
    rankCandidatesForJob(jobId, { limit: PAIR_LIMIT, onlyOpen: true }),
    prisma.$queryRaw<{ candidateId: string }[]>`
      SELECT cp.candidate_id::text AS "candidateId" FROM "candidate_positions" cp
      JOIN "candidates" c ON c.id = cp.candidate_id AND c.status = 'open'
      JOIN "jobs" j ON j.id = ${jobId}::uuid AND j.position_id = cp.position_id
      WHERE j.status = 'published' AND j.filled_positions < j.total_positions
      ORDER BY cp.candidate_id LIMIT ${PAIR_LIMIT}`,
  ]);
  return uniqueIds([...semantic.map((row) => row.candidateId), ...skills.map((row) => row.candidateId), ...positions.map((row) => row.candidateId)])
    .map((candidateId) => ({ candidateId, jobId }));
}

async function jobPairsForCandidate(candidateId: string): Promise<Pair[]> {
  const [candidate] = await prisma.$queryRaw<{ hasVector: boolean; status: string }[]>`
    SELECT c.status, EXISTS (
      SELECT 1 FROM "candidate_embeddings" e WHERE e.candidate_id = c.id AND e.model = ${EMBEDDING_MODEL}
        AND e.model_version = ${EMBEDDING_MODEL_VERSION} AND e.content_hash = c.cv_hash
    ) AS "hasVector" FROM "candidates" c WHERE c.id = ${candidateId}::uuid`;
  if (!candidate?.hasVector || candidate.status !== 'open') return [];

  const [semantic, skills, positions] = await Promise.all([
    prisma.$queryRaw<{ jobId: string }[]>`
      SELECT e.job_id::text AS "jobId" FROM "job_embeddings" e
      JOIN "jobs" j ON j.id = e.job_id AND e.content_hash = j.embedding_hash
        AND j.status = 'published' AND j.filled_positions < j.total_positions
      JOIN "candidate_embeddings" ce ON ce.candidate_id = ${candidateId}::uuid AND ce.model = ${EMBEDDING_MODEL}
        AND ce.model_version = ${EMBEDDING_MODEL_VERSION}
        AND ce.content_hash = (SELECT cv_hash FROM candidates WHERE id = ce.candidate_id)
      WHERE e.model = ${EMBEDDING_MODEL} AND e.model_version = ${EMBEDDING_MODEL_VERSION}
        AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.candidate_id = ${candidateId}::uuid AND a.job_id = j.id)
      ORDER BY e.embedding <=> ce.embedding LIMIT ${PAIR_LIMIT}`,
    prisma.$queryRaw<{ jobId: string }[]>`
      SELECT DISTINCT js.job_id::text AS "jobId" FROM "candidate_skills" cs
      JOIN "job_skills" js ON js.skill_id = cs.skill_id
      JOIN "jobs" j ON j.id = js.job_id AND j.status = 'published' AND j.filled_positions < j.total_positions
      WHERE cs.candidate_id = ${candidateId}::uuid
        AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.candidate_id = ${candidateId}::uuid AND a.job_id = j.id)
      ORDER BY js.job_id LIMIT ${PAIR_LIMIT}`,
    prisma.$queryRaw<{ jobId: string }[]>`
      SELECT j.id::text AS "jobId" FROM "candidate_positions" cp
      JOIN "jobs" j ON j.position_id = cp.position_id AND j.status = 'published' AND j.filled_positions < j.total_positions
      WHERE cp.candidate_id = ${candidateId}::uuid
        AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.candidate_id = ${candidateId}::uuid AND a.job_id = j.id)
      ORDER BY j.id LIMIT ${PAIR_LIMIT}`,
  ]);
  return uniqueIds([...semantic.map((row) => row.jobId), ...skills.map((row) => row.jobId), ...positions.map((row) => row.jobId)])
    .map((jobId) => ({ candidateId, jobId }));
}

function uniqueIds(values: string[]): string[] {
  return [...new Set(values)].slice(0, PAIR_LIMIT * 2);
}

async function computeAndStore(pairs: Pair[]): Promise<void> {
  const jobIds = uniqueIds(pairs.map((pair) => pair.jobId));
  const candidateIds = uniqueIds(pairs.map((pair) => pair.candidateId));
  const [jobs, candidates, vectors] = await Promise.all([
    prisma.job.findMany({
      where: { id: { in: jobIds }, status: 'published' },
      select: {
        id: true, title: true, experience: true, positionId: true, embeddingHash: true, totalPositions: true, filledPositions: true,
        position: { select: { name: true } },
        jobCategory: { select: { translations: { where: { locale: 'en' }, select: { name: true }, take: 1 } } },
        skills: { select: { skillId: true, isRequired: true, importance: true, skill: { select: { name: true } } } },
      },
    }),
    prisma.candidate.findMany({
      where: {
        id: { in: candidateIds }, status: 'open', cvHash: { not: null },
        applications: { none: { status: { in: BUSY } } },
      },
      select: {
        id: true, cvHash: true, talentProfile: true,
        skills: { select: { skillId: true, proficiency: true, yearsExperience: true } },
        positions: { select: { positionId: true, position: { select: { name: true } } } },
      },
    }),
    prisma.$queryRaw<{ candidateId: string; jobId: string; similarity: number }[]>`
      SELECT ce.candidate_id::text AS "candidateId", je.job_id::text AS "jobId",
        (1 - (ce.embedding <=> je.embedding))::float8 AS similarity
      FROM "candidate_embeddings" ce
      JOIN "candidates" c ON c.id = ce.candidate_id AND ce.content_hash = c.cv_hash
      JOIN "job_embeddings" je ON je.model = ${EMBEDDING_MODEL} AND je.model_version = ${EMBEDDING_MODEL_VERSION}
      JOIN "jobs" j ON j.id = je.job_id AND je.content_hash = j.embedding_hash
      WHERE ce.model = ${EMBEDDING_MODEL} AND ce.model_version = ${EMBEDDING_MODEL_VERSION}
        AND ce.candidate_id = ANY(${uniqueIds(pairs.map((pair) => pair.candidateId))}::uuid[])
        AND je.job_id = ANY(${uniqueIds(pairs.map((pair) => pair.jobId))}::uuid[])
        AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.candidate_id = ce.candidate_id AND a.job_id = je.job_id)
        AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.candidate_id = ce.candidate_id AND a.status = ANY(${BUSY}::text[]))
        AND (ce.candidate_id, je.job_id) IN (${Prisma.join(pairs.map((pair) => Prisma.sql`(${pair.candidateId}::uuid, ${pair.jobId}::uuid)`))})`,
  ]);
  const jobMap = new Map(jobs.filter((job) => job.filledPositions < job.totalPositions).map((job) => [job.id, job]));
  const candidateMap = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const similarityMap = new Map(vectors.map((row) => [`${row.candidateId}:${row.jobId}`, row.similarity]));

  const prepared = pairs.flatMap((pair) => {
    const job = jobMap.get(pair.jobId);
    const candidate = candidateMap.get(pair.candidateId);
    const cosineSimilarity = similarityMap.get(`${pair.candidateId}:${pair.jobId}`);
    if (!job || !candidate || !candidate.cvHash || !job.embeddingHash || cosineSimilarity === undefined) return [];
    const profile = talentProfileSchema.safeParse(candidate.talentProfile);
    const profileData = profile.success ? profile.data : null;
    const jobSkills: MatchSkill[] = job.skills.map((skill) => ({
      skillId: skill.skillId, name: skill.skill.name, importance: skill.importance,
      isRequired: skill.isRequired, proficiency: null, has: false,
    }));
    const score = scoreCandidateJob({
      cosineSimilarity,
      candidateSkills: candidate.skills.map((skill) => ({
        skillId: skill.skillId, proficiency: skill.proficiency,
        yearsExperience: skill.yearsExperience?.toNumber() ?? null,
      })),
      jobSkills,
      candidateYearsOfExperience: profileData?.yearsOfExperience ?? null,
      candidatePositionIds: candidate.positions.map((position) => position.positionId),
      candidatePositionNames: candidate.positions.map((position) => position.position.name),
      candidateExperienceTitles: profileData?.experience.map((experience) => experience.title) ?? [],
      jobPositionId: job.positionId,
      jobPositionName: job.position?.name ?? null,
      jobCategoryName: job.jobCategory.translations[0]?.name ?? null,
      jobExperience: job.experience,
    });
    if (![score.overallScore, score.skillScore, score.experienceScore, score.semanticScore].every(isValidScore)) {
      throw new Error('Scoring output failed validation.');
    }
    const explanation = {
      ...score.explanation,
      semantic: { ...((score.explanation.semantic as Record<string, unknown>)), embeddingModel: EMBEDDING_MODEL, embeddingModelVersion: EMBEDDING_MODEL_VERSION },
      source: { candidateCvHash: candidate.cvHash, jobEmbeddingHash: job.embeddingHash },
    } as Prisma.InputJsonValue;
    return [{ pair, candidateCvHash: candidate.cvHash, jobEmbeddingHash: job.embeddingHash, ...score, explanation }];
  });

  for (let offset = 0; offset < prepared.length; offset += 20) {
    const chunk = prepared.slice(offset, offset + 20);
    await Promise.all(chunk.map(({ pair, ...result }) => prisma.aiMatchingResult.upsert({
      where: { candidateId_jobId_modelVersion: { candidateId: pair.candidateId, jobId: pair.jobId, modelVersion: AI_MATCHING_MODEL_VERSION } },
      create: {
        candidateId: pair.candidateId, jobId: pair.jobId, modelVersion: AI_MATCHING_MODEL_VERSION,
        overallScore: result.overallScore, skillScore: result.skillScore, experienceScore: result.experienceScore,
        semanticScore: result.semanticScore, explanation: result.explanation,
        candidateCvHash: result.candidateCvHash, jobEmbeddingHash: result.jobEmbeddingHash, invalidatedAt: null,
      },
      update: {
        overallScore: result.overallScore, skillScore: result.skillScore, experienceScore: result.experienceScore,
        semanticScore: result.semanticScore, explanation: result.explanation,
        candidateCvHash: result.candidateCvHash, jobEmbeddingHash: result.jobEmbeddingHash, invalidatedAt: null,
        createdAt: new Date(),
      },
    })));
  }
}

/** Current agency-staff results for a job. Client users cannot query the private talent pool. */
export async function getAiMatchingResultsForJob(jobId: string, limit = 25) {
  await requireView('people');
  if (!isUuid(jobId)) return [];
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
  return prisma.$queryRaw<{
    candidateId: string; jobId: string; modelVersion: string; overallScore: number;
    skillScore: number; experienceScore: number; semanticScore: number; explanation: Prisma.JsonValue; createdAt: Date;
  }[]>`
    SELECT r.candidate_id AS "candidateId", r.job_id AS "jobId", r.model_version AS "modelVersion",
      r.overall_score AS "overallScore", r.skill_score AS "skillScore", r.experience_score AS "experienceScore",
      r.semantic_score AS "semanticScore", r.explanation, r.created_at AS "createdAt"
    FROM "ai_matching_results" r
    JOIN "candidates" c ON c.id = r.candidate_id AND c.cv_hash = r.candidate_cv_hash AND c.status = 'open'
    JOIN "jobs" j ON j.id = r.job_id AND j.embedding_hash = r.job_embedding_hash AND j.status = 'published'
    WHERE r.job_id = ${jobId}::uuid AND r.model_version = ${AI_MATCHING_MODEL_VERSION}
      AND r.invalidated_at IS NULL
      AND r.explanation #>> '{semantic,embeddingModelVersion}' = ${EMBEDDING_MODEL_VERSION}
      AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.candidate_id = c.id AND a.job_id = j.id)
      AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.candidate_id = c.id AND a.status = ANY(${BUSY}::text[]))
    ORDER BY r.overall_score DESC, r.created_at DESC
    LIMIT ${safeLimit}`;
}
