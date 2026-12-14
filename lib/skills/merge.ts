import 'server-only';
// Merging a duplicate skill into the one to keep: the safe way to retire a skill in use.
import { prisma } from '@/lib/prisma';
import { isUuid } from '@/lib/utils';
import { SKILL_PROFICIENCIES } from '@/schemas/SkillSchemas';
import { fail, ok, type Db, type SkillResult } from './types';

export type MergeSummary = { candidateSkills: number; jobSkills: number };

/**
 * Moves everything from `sourceId` to `targetId`, then deletes the source and keeps its
 * name as an alias of the target, so free text still resolves. Where someone already
 * had both, the stronger value wins: higher proficiency, more years, required over
 * optional, higher importance. All in one transaction; nothing is lost on failure.
 */
export async function mergeSkills(sourceId: string, targetId: string): Promise<SkillResult<MergeSummary>> {
  if (!isUuid(sourceId) || !isUuid(targetId)) return fail('not_found', 'This skill no longer exists.');
  if (sourceId === targetId) return fail('invalid', 'Choose two different skills.');

  return prisma.$transaction(async (tx) => {
    // Lock both rows so no one edits or deletes them mid-merge; fixed order avoids deadlocks.
    const locked = await tx.$queryRaw<{ id: string; normalized_name: string }[]>`
      SELECT id, normalized_name FROM "skills"
      WHERE id IN (${sourceId}::uuid, ${targetId}::uuid)
      ORDER BY id FOR UPDATE`;
    const source = locked.find((s) => s.id === sourceId);
    if (!source || !locked.some((s) => s.id === targetId)) return fail('not_found', 'A skill no longer exists.');

    const candidateSkills = await moveCandidateSkills(tx, sourceId, targetId);
    const jobSkills = await moveJobSkills(tx, sourceId, targetId);
    await moveLabels(tx, sourceId, targetId);
    await tx.skill.delete({ where: { id: sourceId } });
    await tx.skillAlias.create({ data: { skillId: targetId, normalizedAlias: source.normalized_name } });
    return ok({ candidateSkills, jobSkills });
  });
}

async function moveCandidateSkills(tx: Db, sourceId: string, targetId: string): Promise<number> {
  const levels = [...SKILL_PROFICIENCIES];
  const moved = await tx.$executeRaw`
    INSERT INTO "candidate_skills" AS cs
      (candidate_id, skill_id, proficiency, years_experience, source, created_at, updated_at)
    SELECT candidate_id, ${targetId}::uuid, proficiency, years_experience, source, created_at, now()
    FROM "candidate_skills" WHERE skill_id = ${sourceId}::uuid
    ON CONFLICT (candidate_id, skill_id) DO UPDATE SET
      proficiency = CASE
        WHEN coalesce(array_position(${levels}::text[], EXCLUDED.proficiency), 0)
           > coalesce(array_position(${levels}::text[], cs.proficiency), 0)
        THEN EXCLUDED.proficiency ELSE cs.proficiency END,
      years_experience = GREATEST(cs.years_experience, EXCLUDED.years_experience),
      updated_at = now()`;
  await tx.candidateSkill.deleteMany({ where: { skillId: sourceId } });
  return moved;
}

async function moveJobSkills(tx: Db, sourceId: string, targetId: string): Promise<number> {
  const moved = await tx.$executeRaw`
    INSERT INTO "job_skills" AS js (job_id, skill_id, is_required, importance, created_at, updated_at)
    SELECT job_id, ${targetId}::uuid, is_required, importance, created_at, now()
    FROM "job_skills" WHERE skill_id = ${sourceId}::uuid
    ON CONFLICT (job_id, skill_id) DO UPDATE SET
      is_required = js.is_required OR EXCLUDED.is_required,
      importance = GREATEST(js.importance, EXCLUDED.importance),
      updated_at = now()`;
  await tx.jobSkill.deleteMany({ where: { skillId: sourceId } });
  return moved;
}

/** Aliases move over; a translation moves only to a locale the target has none in. */
async function moveLabels(tx: Db, sourceId: string, targetId: string): Promise<void> {
  await tx.skillAlias.updateMany({ where: { skillId: sourceId }, data: { skillId: targetId } });
  const taken = await tx.skillTranslation.findMany({ where: { skillId: targetId }, select: { locale: true } });
  await tx.skillTranslation.updateMany({
    where: { skillId: sourceId, locale: { notIn: taken.map((t) => t.locale) } },
    data: { skillId: targetId },
  });
  // The rest go with the source (ON DELETE CASCADE).
}
