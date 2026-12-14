import 'server-only';
// A person's structured skills. Callers (admin Server Actions) authorize first.
import { prisma } from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma/client';
import { isForeignKeyViolation } from '@/lib/admin/form';
import { isUuid } from '@/lib/utils';
import { defaultLocale } from '@/types/locale';
import { candidateSkillSchema, type CandidateSkillInput } from '@/schemas/SkillSchemas';
import { talentProfileSchema } from '@/schemas/TalentProfileSchema';
import { resolveSkillTerms } from './search';
import { fail, ok, skillSummarySelect, type Db, type SkillLabel, type SkillResult, type SkillSummary } from './types';

const candidateSkillSelect = {
  proficiency: true,
  yearsExperience: true,
  source: true,
  skill: { select: { ...skillSummarySelect, translations: { select: { locale: true, name: true } } } },
} as const satisfies Prisma.CandidateSkillSelect;

type CandidateSkillRow = Prisma.CandidateSkillGetPayload<{ select: typeof candidateSkillSelect }>;

export type CandidateSkillView = {
  skill: SkillLabel;
  proficiency: string | null;
  yearsExperience: number | null;
  source: string;
};

export function toLabel(skill: CandidateSkillRow['skill'], locale: string): SkillLabel {
  const { translations, ...summary } = skill;
  return { ...summary, label: translations.find((t) => t.locale === locale)?.name ?? summary.name };
}

/**
 * Gives a person a skill, or updates proficiency, years and source if they already
 * have it (one row per person per skill, so calling twice never duplicates).
 */
export async function addCandidateSkill(input: CandidateSkillInput, db: Db = prisma): Promise<SkillResult<null>> {
  const parsed = candidateSkillSchema.safeParse(input);
  if (!parsed.success) return fail('invalid', parsed.error.issues[0]?.message ?? 'Invalid skill.');
  const { candidateId, skillId, ...fields } = parsed.data;
  try {
    await db.candidateSkill.upsert({
      where: { candidateId_skillId: { candidateId, skillId } },
      create: { candidateId, skillId, ...fields },
      update: fields,
    });
    return ok(null);
  } catch (error) {
    if (isForeignKeyViolation(error)) return fail('not_found', 'This candidate or skill no longer exists.');
    throw error;
  }
}

/** True when the person had the skill. */
export async function removeCandidateSkill(candidateId: string, skillId: string, db: Db = prisma): Promise<boolean> {
  if (!isUuid(candidateId) || !isUuid(skillId)) return false;
  const removed = await db.candidateSkill.deleteMany({ where: { candidateId, skillId } });
  return removed.count > 0;
}

/** A person's skills, alphabetical, labelled in `locale`. */
export async function listCandidateSkills(candidateId: string, locale: string = defaultLocale): Promise<CandidateSkillView[]> {
  if (!isUuid(candidateId)) return [];
  const rows = await prisma.candidateSkill.findMany({
    where: { candidateId },
    select: candidateSkillSelect,
    orderBy: { skill: { name: 'asc' } },
  });
  return rows.map((row) => ({
    skill: toLabel(row.skill, locale),
    proficiency: row.proficiency,
    yearsExperience: row.yearsExperience === null ? null : row.yearsExperience.toNumber(),
    source: row.source,
  }));
}

export type SkillSuggestions = { suggestions: { term: string; skill: SkillSummary }[]; unmatched: string[] };

/**
 * Catalog skills found in the person's anonymised CV profile (talent_profile.skills)
 * that they don't have yet. Read-only: nothing is saved. A person confirms each one,
 * which is then added with source 'cv_confirmed'. The profile is validated first; an
 * invalid or missing one gives no suggestions.
 */
export async function suggestSkillsFromTalentProfile(candidateId: string): Promise<SkillSuggestions> {
  const empty: SkillSuggestions = { suggestions: [], unmatched: [] };
  if (!isUuid(candidateId)) return empty;
  const candidate = await prisma.candidate.findUnique({
    where: { id: candidateId },
    select: { talentProfile: true, skills: { select: { skillId: true } } },
  });
  const profile = talentProfileSchema.safeParse(candidate?.talentProfile);
  if (!candidate || !profile.success) return empty;

  const { matched, unmatched } = await resolveSkillTerms(profile.data.skills);
  const has = new Set(candidate.skills.map((s) => s.skillId));
  const seen = new Set<string>();
  const suggestions = matched.filter(({ skill }) => !has.has(skill.id) && !seen.has(skill.id) && seen.add(skill.id));
  return { suggestions, unmatched };
}
