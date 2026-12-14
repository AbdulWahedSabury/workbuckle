import 'server-only';
import { prisma } from '@/lib/prisma';
import { requireAdmin, requireView } from '@/lib/admin/auth';
import { isUuid } from '@/lib/utils';
import { ACTIVE_APPLICATION_STATUSES } from '@/schemas/AdminSchemas';
import { AI_MATCHING_MODEL_VERSION } from '@/lib/ai-matching/scoring';
import { EMBEDDING_MODEL, EMBEDDING_MODEL_VERSION, cvPreview, matchPercent } from './vector';

/** Matched candidates shown per job. */
export const MATCH_LIMIT = 25;

/** Characters of CV text read for the preview (the skills section is usually near the top). */
const PREVIEW_SOURCE_CHARS = 4000;

/** A job with its assigned candidates, for the admin job page. Admin and viewer only (not client users). */
export async function getJobMatchDetail(jobId: string) {
  await requireView('people');
  if (!isUuid(jobId)) return null;
  return prisma.job.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      title: true,
      salary: true,
      salaryMin: true,
      salaryMax: true,
      salaryCurrency: true,
      salaryPeriod: true,
      status: true,
      totalPositions: true,
      filledPositions: true,
      embeddedAt: true,
      client: { select: { name: true } },
      city: { select: { name: true } },
      jobType: { select: { name: true } },
      position: { select: { name: true } },
      applications: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          createdAt: true,
          candidate: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        },
      },
    },
  });
}

export type JobMatchDetail = NonNullable<Awaited<ReturnType<typeof getJobMatchDetail>>>;

export type MatchedCandidate = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  preview: string;
  /** 0–100, from cosine similarity between the CV and job vectors. */
  match: number;
  /** Component scores are present after the composite matching worker has processed the pair. */
  aiScores?: { skills: number; experience: number; semantic: number };
  aiReasons?: { matchedRequired: string[]; missingRequired: string[]; matchedOptional: string[]; missingOptional: string[] };
};

type MatchRow = Omit<MatchedCandidate, 'preview' | 'match'> & { cvText: string | null; similarity: number };

/**
 * The talent pool ranked by how close each CV is to the job, best first: open
 * people with an indexed CV, nothing in progress anywhere (as in the talent
 * pool) and no application for this job, even a rejected one.
 * Empty until the job itself is indexed.
 */
export async function getMatchedCandidates(jobId: string, limit = MATCH_LIMIT): Promise<MatchedCandidate[]> {
  await requireView('people');
  if (!isUuid(jobId)) return [];
  const busy = [...ACTIVE_APPLICATION_STATUSES, 'hired'];

  const composite = await prisma.$queryRaw<{
    id: string; firstName: string; lastName: string; email: string; phone: string; cvText: string | null;
    overallScore: number; skillScore: number; experienceScore: number; semanticScore: number;
    explanation: { skills?: { matchedRequired?: string[]; missingRequired?: string[]; matchedOptional?: string[]; missingOptional?: string[] } };
  }[]>`
    SELECT c.id, c.first_name AS "firstName", c.last_name AS "lastName", c.email, c.phone,
      left(c.cv_text, ${PREVIEW_SOURCE_CHARS}) AS "cvText", r.overall_score AS "overallScore",
      r.skill_score AS "skillScore", r.experience_score AS "experienceScore", r.semantic_score AS "semanticScore", r.explanation
    FROM "ai_matching_results" r
    JOIN "candidates" c ON c.id = r.candidate_id AND c.cv_hash = r.candidate_cv_hash AND c.status = 'open'
    JOIN "jobs" j ON j.id = r.job_id AND j.embedding_hash = r.job_embedding_hash
    WHERE r.job_id = ${jobId}::uuid AND r.model_version = ${AI_MATCHING_MODEL_VERSION} AND r.invalidated_at IS NULL
      AND r.explanation #>> '{semantic,embeddingModelVersion}' = ${EMBEDDING_MODEL_VERSION}
      AND j.status <> 'closed' AND j.filled_positions < j.total_positions
      AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.candidate_id = c.id AND a.job_id = j.id)
      AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.candidate_id = c.id AND a.status = ANY(${busy}::text[]))
    ORDER BY r.overall_score DESC, r.created_at DESC
    LIMIT ${limit}`;

  if (composite.length) {
    return composite.map(({ cvText, overallScore, skillScore, experienceScore, semanticScore, explanation, ...person }) => ({
      ...person,
      preview: cvPreview(cvText ?? ''),
      match: overallScore,
      aiScores: { skills: skillScore, experience: experienceScore, semantic: semanticScore },
      aiReasons: {
        matchedRequired: explanation.skills?.matchedRequired ?? [],
        missingRequired: explanation.skills?.missingRequired ?? [],
        matchedOptional: explanation.skills?.matchedOptional ?? [],
        missingOptional: explanation.skills?.missingOptional ?? [],
      },
    }));
  }

  const rows = await prisma.$queryRaw<MatchRow[]>`
    SELECT c.id, c.first_name AS "firstName", c.last_name AS "lastName", c.email, c.phone,
           left(c.cv_text, ${PREVIEW_SOURCE_CHARS}) AS "cvText",
           (1 - (ce.embedding <=> je.embedding))::float8 AS similarity
    FROM "candidates" c
    JOIN "job_embeddings" je ON je.job_id = ${jobId}::uuid AND je.model = ${EMBEDDING_MODEL} AND je.model_version = ${EMBEDDING_MODEL_VERSION}
    JOIN "jobs" j ON j.id = je.job_id AND je.content_hash = j.embedding_hash
    JOIN "candidate_embeddings" ce ON ce.candidate_id = c.id AND ce.model = ${EMBEDDING_MODEL} AND ce.model_version = ${EMBEDDING_MODEL_VERSION} AND ce.content_hash = c.cv_hash
    WHERE c.cv_hash IS NOT NULL
      AND c.status = 'open'
      -- Two NOT EXISTS rather than one with an OR (same rows): each half can use an
      -- index, (candidate_id, job_id) and job_applications_busy_candidate_idx, where the
      -- OR forced a hash join over every application (prisma/INDEX_STRATEGY.md).
      AND NOT EXISTS (
        SELECT 1 FROM "job_applications" a
        WHERE a.candidate_id = c.id AND a.job_id = j.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM "job_applications" a
        WHERE a.candidate_id = c.id AND a.status = ANY(${busy}::text[])
      )
    ORDER BY ce.embedding <=> je.embedding
    LIMIT ${limit}`;

  return rows.map(({ cvText, similarity, ...person }) => ({
    ...person,
    preview: cvPreview(cvText ?? ''),
    match: matchPercent(similarity),
  }));
}

export type AssignableJobOptions = {
  /** False when the person's CV isn't indexed (not yet, or unreadable): `options` then lists every assignable job. */
  matched: boolean;
  options: AssignableJobOption[];
};

export type AssignableJobOption = {
  value: string;
  /** Job title. */
  label: string;
  /** Client, draft flag and positions left. */
  detail: string;
  /** CV-to-job match in percent; null when either side isn't indexed. */
  match: number | null;
};

type AssignableJobRow = {
  id: string;
  title: string;
  status: string;
  remaining: number;
  clientName: string;
  similarity: number | null;
};

function jobOption(job: AssignableJobRow): AssignableJobOption {
  return {
    value: job.id,
    label: job.title,
    detail: `${job.clientName}${job.status === 'draft' ? ' (draft)' : ''} · ${job.remaining} open`,
    match: job.similarity === null ? null : matchPercent(job.similarity),
  };
}

/**
 * Jobs a person can be assigned to (not closed, a position left, not applied
 * for yet), ranked by their CV match. A score of 0 is still shown so admins
 * can compare every available job. If their CV isn't indexed there is nothing
 * to rank, so every assignable job is listed (newest first) without a score.
 */
export async function getMatchedJobOptions(personId: string): Promise<AssignableJobOptions> {
  await requireAdmin();
  if (!isUuid(personId)) return { matched: false, options: [] };

  const rows = await prisma.$queryRaw<AssignableJobRow[]>`
    SELECT j.id, j.title, j.status, (j.total_positions - j.filled_positions)::int AS remaining,
           cl.name AS "clientName",
           CASE WHEN ce.embedding IS NULL OR je.embedding IS NULL THEN NULL
                ELSE (1 - (ce.embedding <=> je.embedding))::float8 END AS similarity
    FROM "jobs" j
    JOIN "clients" cl ON cl.id = j.client_id
    JOIN "candidates" c ON c.id = ${personId}::uuid
    LEFT JOIN "candidate_embeddings" ce ON ce.candidate_id = c.id AND ce.model = ${EMBEDDING_MODEL} AND ce.model_version = ${EMBEDDING_MODEL_VERSION} AND ce.content_hash = c.cv_hash
    LEFT JOIN "job_embeddings" je ON je.job_id = j.id AND je.model = ${EMBEDDING_MODEL} AND je.model_version = ${EMBEDDING_MODEL_VERSION} AND je.content_hash = j.embedding_hash
    WHERE j.status <> 'closed'
      AND j.filled_positions < j.total_positions
      AND NOT EXISTS (SELECT 1 FROM "job_applications" a WHERE a.job_id = j.id AND a.candidate_id = c.id)
    ORDER BY similarity DESC NULLS LAST, j.created_at DESC`;

  const indexed = rows.some((row) => row.similarity !== null);
  if (!indexed) return { matched: false, options: rows.map(jobOption) };

  const options = rows
    .filter((row) => row.similarity !== null)
    .map(jobOption);
  return { matched: true, options };
}

/** Read the available match score; missing embeddings are generated by the background worker. */
export async function getCandidateJobMatchPercent(candidateId: string, jobId: string): Promise<number | null> {
  await requireAdmin();
  if (!isUuid(candidateId) || !isUuid(jobId)) return null;

  const rows = await prisma.$queryRaw<{ similarity: number | null }[]>`
    SELECT CASE WHEN ce.embedding IS NULL OR je.embedding IS NULL THEN NULL
                ELSE (1 - (ce.embedding <=> je.embedding))::float8 END AS similarity
    FROM "candidates" c
    JOIN "jobs" j ON j.id = ${jobId}::uuid
    LEFT JOIN "candidate_embeddings" ce ON ce.candidate_id = c.id AND ce.model = ${EMBEDDING_MODEL} AND ce.model_version = ${EMBEDDING_MODEL_VERSION} AND ce.content_hash = c.cv_hash
    LEFT JOIN "job_embeddings" je ON je.job_id = j.id AND je.model = ${EMBEDDING_MODEL} AND je.model_version = ${EMBEDDING_MODEL_VERSION} AND je.content_hash = j.embedding_hash
    WHERE c.id = ${candidateId}::uuid`;
  const similarity = rows[0]?.similarity;
  return similarity === null || similarity === undefined ? null : matchPercent(similarity);
}

/** How much of the open talent pool can be matched: CVs indexed, still waiting, or unreadable. */
export async function getPoolIndexStats(): Promise<{ indexed: number; pending: number; unreadable: number }> {
  await requireView('people');
  const where = { status: 'open', cvUrl: { not: null } };
  const [pending, unreadable, total] = await Promise.all([
    prisma.candidate.count({ where: { ...where, embeddedAt: null } }),
    prisma.candidate.count({ where: { ...where, embeddedAt: { not: null }, cvText: null } }),
    prisma.candidate.count({ where }),
  ]);
  return { indexed: total - pending - unreadable, pending, unreadable };
}
