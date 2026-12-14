import 'server-only';
// Skill-based matching between jobs and people (formula: lib/skills/scoring.ts).
// Complements the CV vector matching in lib/matching; it does not replace it.
// Callers authorize first: results are candidate ids and scores, no contact data.
import { prisma } from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma/client';
import { isUuid } from '@/lib/utils';
import { defaultLocale } from '@/types/locale';
import { listJobSkills, type JobSkillView } from './job-skills';
import {
  PROFICIENCY_FACTOR,
  REQUIRED_MULTIPLIER,
  UNKNOWN_PROFICIENCY_FACTOR,
  matchRatio,
  toPercent,
} from './scoring';
import type { SkillLabel } from './types';

export type SkillMatchOptions = {
  /** Default 25, at most 200. */
  limit?: number;
  /** Only people whose status is open (default true). */
  onlyOpen?: boolean;
  /** Only people with every required skill (default false). */
  requireAllRequired?: boolean;
  /** 0..100 (default 0). */
  minScore?: number;
};

export type SkillMatch = {
  candidateId: string;
  /** 0..100. */
  score: number;
  matchedCount: number;
  matchedRequired: number;
  requiredCount: number;
};

/** CASE expression over cs.proficiency, generated from PROFICIENCY_FACTOR (values are parameters). */
const factorSql = Prisma.sql`CASE cs.proficiency ${Prisma.join(
  Object.entries(PROFICIENCY_FACTOR).map(([level, f]) => Prisma.sql`WHEN ${level} THEN ${f}::numeric`),
  ' '
)} ELSE ${UNKNOWN_PROFICIENCY_FACTOR}::numeric END`;

/**
 * People ranked by how well their skills cover the job's, best first. Only people
 * with at least one of the job's skills appear. Empty when the job lists no skills.
 */
export async function rankCandidatesForJob(jobId: string, options: SkillMatchOptions = {}): Promise<SkillMatch[]> {
  if (!isUuid(jobId)) return [];
  const limit = Math.min(Math.max(Math.trunc(options.limit ?? 25), 1), 200);
  const minRatio = Math.min(Math.max(options.minScore ?? 0, 0), 100) / 100;
  const onlyOpen = options.onlyOpen ?? true;
  const requireAll = options.requireAllRequired ?? false;
  const openJoin = onlyOpen
    ? Prisma.sql`JOIN "candidates" c ON c.id = cs.candidate_id AND c.status = 'open'`
    : Prisma.empty;

  const rows = await prisma.$queryRaw<(Omit<SkillMatch, 'score'> & { ratio: number })[]>`
    WITH js AS (
      SELECT skill_id, is_required,
             (importance * CASE WHEN is_required THEN ${REQUIRED_MULTIPLIER}::int ELSE 1 END)::numeric AS weight
      FROM "job_skills" WHERE job_id = ${jobId}::uuid
    ), totals AS (
      SELECT sum(weight) AS total, count(*) FILTER (WHERE is_required) AS required FROM js
    )
    SELECT cs.candidate_id AS "candidateId",
           (sum(js.weight * ${factorSql}) / t.total)::float8 AS ratio,
           count(*)::int AS "matchedCount",
           (count(*) FILTER (WHERE js.is_required))::int AS "matchedRequired",
           t.required::int AS "requiredCount"
    FROM js
    JOIN "candidate_skills" cs ON cs.skill_id = js.skill_id
    ${openJoin}
    CROSS JOIN totals t
    GROUP BY cs.candidate_id, t.total, t.required
    HAVING sum(js.weight * ${factorSql}) / t.total >= ${minRatio}::numeric
       AND (NOT ${requireAll}::boolean OR count(*) FILTER (WHERE js.is_required) = t.required)
    ORDER BY ratio DESC, "matchedRequired" DESC, cs.candidate_id
    LIMIT ${limit}`;

  return rows.map(({ ratio, ...row }) => ({ ...row, score: toPercent(ratio) }));
}

export type SkillMatchBreakdown = {
  score: number;
  matched: (JobSkillView & { proficiency: string | null })[];
  missingRequired: SkillLabel[];
  missingOptional: SkillLabel[];
};

/** One person against one job, skill by skill; same score as rankCandidatesForJob. */
export async function scoreCandidateForJob(
  jobId: string,
  candidateId: string,
  locale: string = defaultLocale
): Promise<SkillMatchBreakdown> {
  const jobSkills = await listJobSkills(jobId, locale);
  const empty: SkillMatchBreakdown = { score: 0, matched: [], missingRequired: [], missingOptional: [] };
  if (!jobSkills.length || !isUuid(candidateId)) return empty;

  const has = new Map(
    (
      await prisma.candidateSkill.findMany({
        where: { candidateId, skillId: { in: jobSkills.map((j) => j.skill.id) } },
        select: { skillId: true, proficiency: true },
      })
    ).map((cs) => [cs.skillId, cs.proficiency])
  );

  const scored = jobSkills.map((j) => ({ ...j, has: has.has(j.skill.id), proficiency: has.get(j.skill.id) ?? null }));
  return {
    score: toPercent(matchRatio(scored)),
    matched: jobSkills
      .filter((j) => has.has(j.skill.id))
      .map((j) => ({ ...j, proficiency: has.get(j.skill.id) ?? null })),
    missingRequired: scored.filter((s) => !s.has && s.isRequired).map((s) => s.skill),
    missingOptional: scored.filter((s) => !s.has && !s.isRequired).map((s) => s.skill),
  };
}
