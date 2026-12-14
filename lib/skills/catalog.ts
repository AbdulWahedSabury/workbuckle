import 'server-only';
// The skill catalog: the only place skills, aliases and translations are written.
// Nothing here runs on its own; callers (admin Server Actions) authorize first.
import { prisma } from '@/lib/prisma';
import { isForeignKeyViolation, isUniqueViolation } from '@/lib/admin/form';
import { isUuid } from '@/lib/utils';
import {
  skillAliasSchema,
  skillSchema,
  skillTranslationSchema,
  type SkillInput,
} from '@/schemas/SkillSchemas';
import { normalizeSkillName, skillSlug } from './normalize';
import { fail, ok, skillSummarySelect, type Db, type SkillResult, type SkillSummary } from './types';

/** The display name: trimmed, inner whitespace collapsed, case kept. */
const displayName = (name: string) => name.normalize('NFKC').replace(/\s+/g, ' ').trim();

/** The skill whose name or alias is this normalized term, if any. */
async function findByTerm(db: Db, term: string): Promise<SkillSummary | null> {
  const byName = await db.skill.findUnique({ where: { normalizedName: term }, select: skillSummarySelect });
  if (byName) return byName;
  const alias = await db.skillAlias.findUnique({
    where: { normalizedAlias: term },
    select: { skill: { select: skillSummarySelect } },
  });
  return alias?.skill ?? null;
}

type SkillData = { name: string; normalizedName: string; slug: string; category: string };

/** Validates input and checks the name against other skills' names and aliases. */
async function prepareSkill(db: Db, input: SkillInput, selfId?: string): Promise<SkillResult<SkillData>> {
  const parsed = skillSchema.safeParse(input);
  if (!parsed.success) return fail('invalid', parsed.error.issues[0]?.message ?? 'Invalid skill.');
  const name = displayName(parsed.data.name);
  const normalizedName = normalizeSkillName(name);
  const slug = parsed.data.slug || skillSlug(name);
  if (!slug) return fail('slug_required', 'This name has no Latin letters or digits: enter a slug.');

  const existing = await findByTerm(db, normalizedName);
  if (existing && existing.id !== selfId) {
    return fail('duplicate_name', `"${name}" already exists as "${existing.name}".`);
  }
  return ok({ name, normalizedName, slug, category: parsed.data.category });
}

/** Turns a unique violation on skills into the field that clashed. */
async function uniqueFailure(db: Db, data: SkillData, selfId?: string): Promise<SkillResult<never>> {
  const sameName = await db.skill.findUnique({ where: { normalizedName: data.normalizedName }, select: { id: true } });
  if (sameName && sameName.id !== selfId) return fail('duplicate_name', `"${data.name}" already exists.`);
  return fail('slug_taken', `The slug "${data.slug}" is already in use. Enter another.`);
}

export async function createSkill(input: SkillInput, db: Db = prisma): Promise<SkillResult<SkillSummary>> {
  const prepared = await prepareSkill(db, input);
  if (!prepared.ok) return prepared;
  try {
    return ok(await db.skill.create({ data: prepared.value, select: skillSummarySelect }));
  } catch (error) {
    if (isUniqueViolation(error)) return uniqueFailure(db, prepared.value);
    throw error;
  }
}

export async function updateSkill(
  id: string,
  input: SkillInput,
  db: Db = prisma
): Promise<SkillResult<SkillSummary>> {
  if (!isUuid(id)) return fail('not_found', 'This skill no longer exists.');
  const prepared = await prepareSkill(db, input, id);
  if (!prepared.ok) return prepared;
  try {
    const updated = await db.skill.updateMany({ where: { id }, data: prepared.value });
    if (!updated.count) return fail('not_found', 'This skill no longer exists.');
  } catch (error) {
    if (isUniqueViolation(error)) return uniqueFailure(db, prepared.value, id);
    throw error;
  }
  return ok(await db.skill.findUniqueOrThrow({ where: { id }, select: skillSummarySelect }));
}

/** Refused while any person or job has the skill: merge it into another instead. */
export async function deleteSkill(id: string, db: Db = prisma): Promise<SkillResult<null>> {
  if (!isUuid(id)) return fail('not_found', 'This skill no longer exists.');
  const [people, jobs] = await Promise.all([
    db.candidateSkill.count({ where: { skillId: id } }),
    db.jobSkill.count({ where: { skillId: id } }),
  ]);
  if (people || jobs) {
    return fail('in_use', `Used by ${people} people and ${jobs} jobs. Merge it into another skill instead.`);
  }
  try {
    const deleted = await db.skill.deleteMany({ where: { id } });
    return deleted.count ? ok(null) : fail('not_found', 'This skill no longer exists.');
  } catch (error) {
    // Someone added it to a person or job between the count and the delete (RESTRICT).
    if (isForeignKeyViolation(error)) return fail('in_use', 'This skill was just added somewhere. Try again.');
    throw error;
  }
}

/** Adds another spelling of a skill. Adding one it already has is a no-op. */
export async function addSkillAlias(
  input: { skillId: string; alias: string },
  db: Db = prisma
): Promise<SkillResult<null>> {
  const parsed = skillAliasSchema.safeParse(input);
  if (!parsed.success) return fail('invalid', parsed.error.issues[0]?.message ?? 'Invalid alias.');
  const term = normalizeSkillName(parsed.data.alias);
  const owner = await findByTerm(db, term);
  if (owner) {
    return owner.id === parsed.data.skillId ? ok(null) : fail('alias_taken', `"${parsed.data.alias}" already means "${owner.name}".`);
  }
  try {
    await db.skillAlias.create({ data: { skillId: parsed.data.skillId, normalizedAlias: term } });
    return ok(null);
  } catch (error) {
    if (isForeignKeyViolation(error)) return fail('not_found', 'This skill no longer exists.');
    // Added meanwhile. No retry: inside a caller's transaction the failed statement aborted it.
    if (isUniqueViolation(error)) return fail('alias_taken', `"${parsed.data.alias}" was just added to a skill.`);
    throw error;
  }
}

export async function removeSkillAlias(skillId: string, alias: string, db: Db = prisma): Promise<boolean> {
  if (!isUuid(skillId)) return false;
  const removed = await db.skillAlias.deleteMany({ where: { skillId, normalizedAlias: normalizeSkillName(alias) } });
  return removed.count > 0;
}

/** Sets (or replaces) the skill's name in one locale. */
export async function setSkillTranslation(
  input: { skillId: string; locale: string; name: string },
  db: Db = prisma
): Promise<SkillResult<null>> {
  const parsed = skillTranslationSchema.safeParse(input);
  if (!parsed.success) return fail('invalid', parsed.error.issues[0]?.message ?? 'Invalid translation.');
  const { skillId, locale } = parsed.data;
  const name = displayName(parsed.data.name);
  const data = { name, normalizedName: normalizeSkillName(name) };
  try {
    await db.skillTranslation.upsert({
      where: { skillId_locale: { skillId, locale } },
      create: { skillId, locale, ...data },
      update: data,
    });
    return ok(null);
  } catch (error) {
    if (isForeignKeyViolation(error)) return fail('not_found', 'This skill no longer exists.');
    if (isUniqueViolation(error)) return fail('duplicate_name', `Another skill is already called "${name}" in this language.`);
    throw error;
  }
}

export async function removeSkillTranslation(skillId: string, locale: string, db: Db = prisma): Promise<boolean> {
  if (!isUuid(skillId)) return false;
  const removed = await db.skillTranslation.deleteMany({ where: { skillId, locale } });
  return removed.count > 0;
}
