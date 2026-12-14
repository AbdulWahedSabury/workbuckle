import 'server-only';
// The skills a job asks for. Callers (admin Server Actions) authorize first.
import { prisma } from '@/lib/prisma';
import { isForeignKeyViolation } from '@/lib/admin/form';
import { isUuid } from '@/lib/utils';
import { defaultLocale } from '@/types/locale';
import { jobSkillSchema, type JobSkillInput } from '@/schemas/SkillSchemas';
import { toLabel } from './candidate-skills';
import { fail, ok, skillSummarySelect, type Db, type SkillLabel, type SkillResult } from './types';

export type JobSkillView = { skill: SkillLabel; isRequired: boolean; importance: number };

/** Adds a skill to a job, or updates required/importance if the job already asks for it. */
export async function addJobSkill(input: JobSkillInput, db: Db = prisma): Promise<SkillResult<null>> {
  const parsed = jobSkillSchema.safeParse(input);
  if (!parsed.success) return fail('invalid', parsed.error.issues[0]?.message ?? 'Invalid skill.');
  const { jobId, skillId, ...fields } = parsed.data;
  try {
    await db.jobSkill.upsert({
      where: { jobId_skillId: { jobId, skillId } },
      create: { jobId, skillId, ...fields },
      update: fields,
    });
    return ok(null);
  } catch (error) {
    if (isForeignKeyViolation(error)) return fail('not_found', 'This job or skill no longer exists.');
    throw error;
  }
}

/** True when the job asked for the skill. */
export async function removeJobSkill(jobId: string, skillId: string, db: Db = prisma): Promise<boolean> {
  if (!isUuid(jobId) || !isUuid(skillId)) return false;
  const removed = await db.jobSkill.deleteMany({ where: { jobId, skillId } });
  return removed.count > 0;
}

/** A job's skills: required first, then by importance, then name. */
export async function listJobSkills(jobId: string, locale: string = defaultLocale): Promise<JobSkillView[]> {
  if (!isUuid(jobId)) return [];
  const rows = await prisma.jobSkill.findMany({
    where: { jobId },
    select: {
      isRequired: true,
      importance: true,
      skill: { select: { ...skillSummarySelect, translations: { select: { locale: true, name: true } } } },
    },
    orderBy: [{ isRequired: 'desc' }, { importance: 'desc' }, { skill: { name: 'asc' } }],
  });
  return rows.map((row) => ({ skill: toLabel(row.skill, locale), isRequired: row.isRequired, importance: row.importance }));
}
