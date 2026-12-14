// Skills taxonomy against a real database: catalog, duplicate guards, aliases and
// translations, people's and jobs' skills, delete behaviour, merge, search, resolving
// free text, CV suggestions (never saved) and matching.
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import {
  addSkillAlias,
  createSkill,
  deleteSkill,
  removeSkillAlias,
  setSkillTranslation,
  updateSkill,
} from '@/lib/skills/catalog';
import {
  addCandidateSkill,
  listCandidateSkills,
  removeCandidateSkill,
  suggestSkillsFromTalentProfile,
} from '@/lib/skills/candidate-skills';
import { addJobSkill, listJobSkills, removeJobSkill } from '@/lib/skills/job-skills';
import { mergeSkills } from '@/lib/skills/merge';
import { rankCandidatesForJob, scoreCandidateForJob } from '@/lib/skills/matching';
import { resolveSkillTerms, searchSkills } from '@/lib/skills/search';
import type { SkillInput } from '@/schemas/SkillSchemas';
import type { TalentProfile } from '@/schemas/TalentProfileSchema';
import { assertInvariants, createCandidate, createJob, createJobFixtures, resetDatabase } from './helpers';

beforeEach(resetDatabase);
afterEach(assertInvariants);
afterAll(() => prisma.$disconnect());

async function skill(input: SkillInput) {
  const result = await createSkill(input);
  if (!result.ok) throw new Error(`createSkill failed: ${result.message}`);
  return result.value;
}

async function newJob() {
  return createJob(await createJobFixtures(), 1);
}

const profile = (skills: string[]): TalentProfile => ({
  headline: 'Waiter',
  summary: 'Experienced.',
  yearsOfExperience: 4,
  skills,
  experience: [],
  education: [],
  languages: [],
  certifications: [],
});

describe('catalog and duplicate names', () => {
  it('derives the slug, stores the normalized name, keeps the display name tidy', async () => {
    const excel = await skill({ name: '  Microsoft   Excel ', category: 'tool' });
    expect(excel).toMatchObject({ name: 'Microsoft Excel', slug: 'microsoft-excel', category: 'tool' });
    const row = await prisma.skill.findUniqueOrThrow({ where: { id: excel.id } });
    expect(row.normalizedName).toBe('microsoft excel');
  });

  it('refuses the same name in another case or spacing', async () => {
    await skill({ name: 'Excel' });
    for (const name of ['excel', ' EXCEL ', 'Ｅｘｃｅｌ']) {
      const again = await createSkill({ name, slug: `excel-${name.length}` });
      expect(again).toMatchObject({ ok: false, error: 'duplicate_name' });
    }
    expect(await prisma.skill.count()).toBe(1);
  });

  it('refuses a name that is already another skill’s alias', async () => {
    const excel = await skill({ name: 'Excel' });
    expect(await addSkillAlias({ skillId: excel.id, alias: 'MS Excel' })).toEqual({ ok: true, value: null });
    expect(await createSkill({ name: 'ms excel' })).toMatchObject({ ok: false, error: 'duplicate_name' });
  });

  it('the database enforces it too, whatever the caller', async () => {
    await skill({ name: 'Excel' });
    await expect(
      prisma.skill.create({ data: { name: 'EXCEL', slug: 'excel-2', normalizedName: 'excel' } })
    ).rejects.toMatchObject({ code: 'P2002' });
    // A normalized value that isn't lower-case/trimmed is refused by the CHECK.
    await expect(
      prisma.skill.create({ data: { name: 'Word', slug: 'word', normalizedName: 'Word' } })
    ).rejects.toThrow(/skills_normalized_name_check/);
  });

  it('needs a slug for names with no Latin letters, and reports a slug clash', async () => {
    expect(await createSkill({ name: 'Μαγειρική' })).toMatchObject({ ok: false, error: 'slug_required' });
    expect((await createSkill({ name: 'Μαγειρική', slug: 'cooking-gr' })).ok).toBe(true);
    await skill({ name: 'C' });
    expect(await createSkill({ name: 'C++' })).toMatchObject({ ok: false, error: 'slug_taken' });
    expect((await createSkill({ name: 'C++', slug: 'cpp', category: 'technical' })).ok).toBe(true);
  });

  it('refuses an unknown category at the database too', async () => {
    await expect(
      prisma.skill.create({ data: { name: 'X', slug: 'x', normalizedName: 'x', category: 'magic' } })
    ).rejects.toThrow(/skills_category_check/);
  });

  it('renames, but not onto another skill’s name', async () => {
    const excel = await skill({ name: 'Excel' });
    await skill({ name: 'Word' });
    expect(await updateSkill(excel.id, { name: 'Microsoft Excel', slug: 'excel' })).toMatchObject({
      ok: true,
      value: { name: 'Microsoft Excel', slug: 'excel' },
    });
    expect(await updateSkill(excel.id, { name: 'WORD', slug: 'excel' })).toMatchObject({ ok: false, error: 'duplicate_name' });
    expect(await updateSkill(crypto.randomUUID(), { name: 'Gone' })).toMatchObject({ ok: false, error: 'not_found' });
  });
});

describe('aliases and translations', () => {
  it('an alias belongs to one skill; re-adding it is a no-op; removing works', async () => {
    const [excel, word] = await Promise.all([skill({ name: 'Excel' }), skill({ name: 'Word' })]);
    expect((await addSkillAlias({ skillId: excel.id, alias: 'MS Excel' })).ok).toBe(true);
    expect((await addSkillAlias({ skillId: excel.id, alias: ' ms  EXCEL ' })).ok).toBe(true);
    expect(await addSkillAlias({ skillId: word.id, alias: 'MS Excel' })).toMatchObject({ ok: false, error: 'alias_taken' });
    // An alias can't be another skill's name either.
    expect(await addSkillAlias({ skillId: word.id, alias: 'excel' })).toMatchObject({ ok: false, error: 'alias_taken' });
    expect(await addSkillAlias({ skillId: crypto.randomUUID(), alias: 'Nope' })).toMatchObject({ error: 'not_found' });
    expect(await prisma.skillAlias.count()).toBe(1);
    expect(await removeSkillAlias(excel.id, 'MS EXCEL')).toBe(true);
    expect(await prisma.skillAlias.count()).toBe(0);
  });

  it('stores one label per locale, and a label can’t name two skills in one locale', async () => {
    const [cooking, baking] = await Promise.all([skill({ name: 'Cooking' }), skill({ name: 'Baking' })]);
    expect((await setSkillTranslation({ skillId: cooking.id, locale: 'el', name: 'Μαγειρική' })).ok).toBe(true);
    // Upsert: replacing the Greek label keeps one row.
    expect((await setSkillTranslation({ skillId: cooking.id, locale: 'el', name: 'Μαγείρεμα' })).ok).toBe(true);
    expect(await prisma.skillTranslation.count({ where: { skillId: cooking.id } })).toBe(1);
    expect(await setSkillTranslation({ skillId: baking.id, locale: 'el', name: 'ΜΑΓΕΊΡΕΜΑ' })).toMatchObject({
      ok: false,
      error: 'duplicate_name',
    });
    expect(await setSkillTranslation({ skillId: baking.id, locale: 'en', name: 'x' })).toMatchObject({ error: 'invalid' });
  });
});

describe('candidate skills', () => {
  it('adds, updates in place (never duplicates), lists with a localized label, removes', async () => {
    const person = await createCandidate('Skilled');
    const cooking = await skill({ name: 'Cooking' });
    await setSkillTranslation({ skillId: cooking.id, locale: 'el', name: 'Μαγειρική' });

    const first = await addCandidateSkill({ candidateId: person.id, skillId: cooking.id, proficiency: 'intermediate' });
    expect(first.ok).toBe(true);
    const second = await addCandidateSkill({
      candidateId: person.id, skillId: cooking.id, proficiency: 'expert', yearsExperience: 6.5,
    });
    expect(second.ok).toBe(true);
    expect(await prisma.candidateSkill.count()).toBe(1);

    expect(await listCandidateSkills(person.id, 'el')).toEqual([
      {
        skill: { id: cooking.id, name: 'Cooking', slug: 'cooking', category: 'other', label: 'Μαγειρική' },
        proficiency: 'expert', yearsExperience: 6.5, source: 'admin',
      },
    ]);
    expect(await removeCandidateSkill(person.id, cooking.id)).toBe(true);
    expect(await removeCandidateSkill(person.id, cooking.id)).toBe(false);
  });

  it('the primary key refuses a duplicate pair; CHECKs refuse bad values', async () => {
    const person = await createCandidate('Dup');
    const s = await skill({ name: 'Cooking' });
    await prisma.candidateSkill.create({ data: { candidateId: person.id, skillId: s.id } });
    await expect(prisma.candidateSkill.create({ data: { candidateId: person.id, skillId: s.id } })).rejects.toMatchObject({
      code: 'P2002',
    });
    await expect(
      prisma.candidateSkill.update({
        where: { candidateId_skillId: { candidateId: person.id, skillId: s.id } },
        data: { proficiency: 'guru' },
      })
    ).rejects.toThrow(/candidate_skills_proficiency_check/);
    await expect(
      prisma.candidateSkill.update({
        where: { candidateId_skillId: { candidateId: person.id, skillId: s.id } },
        data: { source: 'cv' },
      })
    ).rejects.toThrow(/candidate_skills_source_check/);
  });

  it('reports a missing person or skill instead of throwing', async () => {
    const s = await skill({ name: 'Cooking' });
    expect(await addCandidateSkill({ candidateId: crypto.randomUUID(), skillId: s.id })).toMatchObject({ error: 'not_found' });
    expect(await addCandidateSkill({ candidateId: 'nope', skillId: s.id })).toMatchObject({ error: 'invalid' });
  });

  it('leaves the talent_profile JSON untouched', async () => {
    const person = await prisma.candidate.update({
      where: { id: (await createCandidate('Profiled')).id },
      data: { talentProfile: profile(['Cooking', 'Barista']) },
    });
    const s = await skill({ name: 'Cooking' });
    await addCandidateSkill({ candidateId: person.id, skillId: s.id });
    await removeCandidateSkill(person.id, s.id);
    const after = await prisma.candidate.findUniqueOrThrow({ where: { id: person.id } });
    expect(after.talentProfile).toEqual(person.talentProfile);
  });
});

describe('job skills', () => {
  it('adds, updates in place, lists required first, removes', async () => {
    const job = await newJob();
    const [a, b] = await Promise.all([skill({ name: 'Barista' }), skill({ name: 'Cooking' })]);
    await addJobSkill({ jobId: job.id, skillId: a.id, isRequired: false, importance: 5 });
    await addJobSkill({ jobId: job.id, skillId: b.id, importance: 2 });
    await addJobSkill({ jobId: job.id, skillId: b.id, importance: 4 });
    expect(await prisma.jobSkill.count()).toBe(2);
    expect((await listJobSkills(job.id)).map((j) => [j.skill.name, j.isRequired, j.importance])).toEqual([
      ['Cooking', true, 4],
      ['Barista', false, 5],
    ]);
    await expect(
      prisma.jobSkill.update({ where: { jobId_skillId: { jobId: job.id, skillId: a.id } }, data: { importance: 9 } })
    ).rejects.toThrow(/job_skills_importance_check/);
    expect(await removeJobSkill(job.id, a.id)).toBe(true);
    expect(await addJobSkill({ jobId: crypto.randomUUID(), skillId: a.id })).toMatchObject({ error: 'not_found' });
  });
});

describe('delete behaviour', () => {
  it('removing a person or job removes their skills; the skill stays', async () => {
    const person = await createCandidate('Leaving');
    const job = await newJob();
    const s = await skill({ name: 'Cooking' });
    await addCandidateSkill({ candidateId: person.id, skillId: s.id });
    await addJobSkill({ jobId: job.id, skillId: s.id });
    await prisma.candidate.delete({ where: { id: person.id } });
    await prisma.job.delete({ where: { id: job.id } });
    expect(await prisma.candidateSkill.count()).toBe(0);
    expect(await prisma.jobSkill.count()).toBe(0);
    expect(await prisma.skill.count()).toBe(1);
  });

  it('a skill in use can’t be deleted (service and database); unused ones can, with their labels', async () => {
    const person = await createCandidate('Holder');
    const used = await skill({ name: 'Cooking' });
    await addCandidateSkill({ candidateId: person.id, skillId: used.id });
    expect(await deleteSkill(used.id)).toMatchObject({ ok: false, error: 'in_use' });
    await expect(prisma.skill.delete({ where: { id: used.id } })).rejects.toBeTruthy();

    const unused = await skill({ name: 'Baking' });
    await addSkillAlias({ skillId: unused.id, alias: 'Pastry' });
    await setSkillTranslation({ skillId: unused.id, locale: 'el', name: 'Αρτοποιία' });
    expect(await deleteSkill(unused.id)).toEqual({ ok: true, value: null });
    expect(await prisma.skillAlias.count()).toBe(0);
    expect(await prisma.skillTranslation.count()).toBe(0);
  });
});

describe('merging duplicates', () => {
  it('moves people and jobs to the kept skill, keeping the stronger values, and the old name resolves', async () => {
    const [both, onlyOld] = await Promise.all([createCandidate('Both'), createCandidate('OnlyOld')]);
    const job = await newJob();
    const keep = await skill({ name: 'Excel' });
    const dupe = await skill({ name: 'Spreadsheets' });
    await addSkillAlias({ skillId: dupe.id, alias: 'Sheets' });

    await addCandidateSkill({ candidateId: both.id, skillId: keep.id, proficiency: 'beginner', yearsExperience: 1 });
    await addCandidateSkill({ candidateId: both.id, skillId: dupe.id, proficiency: 'advanced', yearsExperience: 3 });
    await addCandidateSkill({ candidateId: onlyOld.id, skillId: dupe.id, proficiency: 'expert' });
    await addJobSkill({ jobId: job.id, skillId: keep.id, isRequired: false, importance: 2 });
    await addJobSkill({ jobId: job.id, skillId: dupe.id, isRequired: true, importance: 4 });

    expect(await mergeSkills(dupe.id, keep.id)).toEqual({ ok: true, value: { candidateSkills: 2, jobSkills: 1 } });

    expect(await prisma.skill.findUnique({ where: { id: dupe.id } })).toBeNull();
    const rows = await prisma.candidateSkill.findMany({ orderBy: { candidateId: 'asc' } });
    expect(rows.every((r) => r.skillId === keep.id)).toBe(true);
    const bothRow = rows.find((r) => r.candidateId === both.id);
    expect(bothRow?.proficiency).toBe('advanced');
    expect(bothRow?.yearsExperience?.toNumber()).toBe(3);
    expect(rows.find((r) => r.candidateId === onlyOld.id)?.proficiency).toBe('expert');
    expect(await prisma.jobSkill.findMany()).toMatchObject([{ skillId: keep.id, isRequired: true, importance: 4 }]);

    const resolved = await resolveSkillTerms(['spreadsheets', 'Sheets']);
    expect(resolved.matched.map((m) => m.skill.id)).toEqual([keep.id, keep.id]);
  });

  it('refuses merging a skill into itself or a missing one', async () => {
    const s = await skill({ name: 'Excel' });
    expect(await mergeSkills(s.id, s.id)).toMatchObject({ ok: false, error: 'invalid' });
    expect(await mergeSkills(s.id, crypto.randomUUID())).toMatchObject({ ok: false, error: 'not_found' });
    expect(await prisma.skill.count()).toBe(1);
  });
});

describe('search and resolving free text', () => {
  it('ranks exact, then prefix, then contains; finds aliases and translations; filters by category', async () => {
    const [cook, cookery, pastry] = await Promise.all([
      skill({ name: 'Cook', category: 'technical' }),
      skill({ name: 'Cookery', category: 'technical' }),
      skill({ name: 'Pastry cook', category: 'technical' }),
    ]);
    await skill({ name: 'Customer service', category: 'soft' });
    expect((await searchSkills({ q: 'cook' })).map((s) => s.id)).toEqual([cook.id, cookery.id, pastry.id]);

    await addSkillAlias({ skillId: pastry.id, alias: 'Patissier' });
    expect((await searchSkills({ q: 'PATISS' })).map((s) => s.id)).toEqual([pastry.id]);

    await setSkillTranslation({ skillId: cook.id, locale: 'el', name: 'Μάγειρας' });
    expect(await searchSkills({ q: 'μάγειρ', locale: 'el' })).toMatchObject([{ id: cook.id, label: 'Μάγειρας' }]);

    expect((await searchSkills({ q: '', category: 'soft' })).map((s) => s.name)).toEqual(['Customer service']);
  });

  it('treats % and _ as literal characters', async () => {
    await skill({ name: 'Excel' });
    expect(await searchSkills({ q: '%' })).toEqual([]);
    expect(await searchSkills({ q: '_' })).toEqual([]);
  });

  it('resolves names, aliases and translations; reports the rest and never creates skills', async () => {
    const excel = await skill({ name: 'Excel' });
    const cooking = await skill({ name: 'Cooking' });
    await addSkillAlias({ skillId: excel.id, alias: 'MS Excel' });
    await setSkillTranslation({ skillId: cooking.id, locale: 'el', name: 'Μαγειρική' });

    const result = await resolveSkillTerms(['EXCEL', 'ms excel', ' Μαγειρική', 'Juggling', 'juggling', '']);
    expect(result.matched.map((m) => [m.term, m.skill.name])).toEqual([
      ['excel', 'Excel'],
      ['ms excel', 'Excel'],
      ['μαγειρική', 'Cooking'],
    ]);
    expect(result.unmatched).toEqual(['juggling']);
    expect(await prisma.skill.count()).toBe(2);
  });
});

describe('CV suggestions', () => {
  it('suggests catalog skills from the profile that the person lacks, and saves nothing', async () => {
    const person = await createCandidate('FromCv');
    await prisma.candidate.update({
      where: { id: person.id },
      data: { talentProfile: profile(['Cooking', 'MS Excel', 'Excel', 'Fire eating']) },
    });
    const [cooking, excel] = await Promise.all([skill({ name: 'Cooking' }), skill({ name: 'Excel' })]);
    await addSkillAlias({ skillId: excel.id, alias: 'MS Excel' });
    await addCandidateSkill({ candidateId: person.id, skillId: cooking.id });

    const before = await prisma.candidateSkill.count();
    const result = await suggestSkillsFromTalentProfile(person.id);
    // Excel once although two CV terms name it; Cooking left out because they already have it.
    expect(result.suggestions.map((s) => s.skill.name)).toEqual(['Excel']);
    expect(result.unmatched).toEqual(['fire eating']);
    expect(await prisma.candidateSkill.count()).toBe(before);
    expect(await prisma.skill.count()).toBe(2);
  });

  it('gives nothing for a missing or invalid profile', async () => {
    const person = await createCandidate('NoCv');
    await skill({ name: 'Cooking' });
    expect(await suggestSkillsFromTalentProfile(person.id)).toEqual({ suggestions: [], unmatched: [] });
    await prisma.candidate.update({ where: { id: person.id }, data: { talentProfile: { skills: 'Cooking' } } });
    expect(await suggestSkillsFromTalentProfile(person.id)).toEqual({ suggestions: [], unmatched: [] });
  });
});

describe('matching', () => {
  async function scenario() {
    const job = await newJob();
    const [cook, hygiene, greek] = await Promise.all([
      skill({ name: 'Cooking' }),
      skill({ name: 'Food hygiene' }),
      skill({ name: 'Greek', category: 'language' }),
    ]);
    // weights: cooking 5×2 = 10, hygiene 3×2 = 6, greek 2×1 = 2 → total 18
    await addJobSkill({ jobId: job.id, skillId: cook.id, isRequired: true, importance: 5 });
    await addJobSkill({ jobId: job.id, skillId: hygiene.id, isRequired: true, importance: 3 });
    await addJobSkill({ jobId: job.id, skillId: greek.id, isRequired: false, importance: 2 });

    const [full, partial, optionalOnly, closed, none] = await Promise.all(
      ['Full', 'Partial', 'OptionalOnly', 'Closed', 'None'].map((n) => createCandidate(n))
    );
    for (const id of [cook.id, hygiene.id, greek.id]) {
      await addCandidateSkill({ candidateId: full.id, skillId: id, proficiency: 'expert' });
      await addCandidateSkill({ candidateId: closed.id, skillId: id, proficiency: 'expert' });
    }
    await addCandidateSkill({ candidateId: partial.id, skillId: cook.id, proficiency: 'advanced' });
    await addCandidateSkill({ candidateId: optionalOnly.id, skillId: greek.id });
    await prisma.candidate.update({ where: { id: closed.id }, data: { status: 'inactive' } });
    return { job, full, partial, optionalOnly, closed, none, hygiene };
  }

  it('ranks open people by weighted coverage; people with none of the skills are left out', async () => {
    const { job, full, partial, optionalOnly } = await scenario();
    const ranked = await rankCandidatesForJob(job.id);
    expect(ranked).toEqual([
      { candidateId: full.id, score: 100, matchedCount: 3, matchedRequired: 2, requiredCount: 2 },
      // 10 × 0.9 / 18 = 50%
      { candidateId: partial.id, score: 50, matchedCount: 1, matchedRequired: 1, requiredCount: 2 },
      // 2 × 0.75 (level unknown) / 18 = 8.3%
      { candidateId: optionalOnly.id, score: 8, matchedCount: 1, matchedRequired: 0, requiredCount: 2 },
    ]);
  });

  it('filters: every required skill, a minimum score, closed people included on request', async () => {
    const { job, full, closed } = await scenario();
    expect((await rankCandidatesForJob(job.id, { requireAllRequired: true })).map((r) => r.candidateId)).toEqual([full.id]);
    expect((await rankCandidatesForJob(job.id, { minScore: 40 })).length).toBe(2);
    const all = await rankCandidatesForJob(job.id, { onlyOpen: false });
    expect(all.map((r) => r.candidateId)).toContain(closed.id);
    expect(await rankCandidatesForJob(job.id, { limit: 1 })).toHaveLength(1);
  });

  it('the per-person breakdown agrees with the ranking and lists what is missing', async () => {
    const { job, partial, none, hygiene } = await scenario();
    const breakdown = await scoreCandidateForJob(job.id, partial.id);
    expect(breakdown.score).toBe(50);
    expect(breakdown.matched.map((m) => [m.skill.name, m.proficiency])).toEqual([['Cooking', 'advanced']]);
    expect(breakdown.missingRequired.map((s) => s.id)).toEqual([hygiene.id]);
    expect(breakdown.missingOptional.map((s) => s.name)).toEqual(['Greek']);
    expect((await scoreCandidateForJob(job.id, none.id)).score).toBe(0);
  });

  it('a job with no skills matches no one', async () => {
    await createCandidate('Anyone');
    const job = await newJob();
    expect(await rankCandidatesForJob(job.id)).toEqual([]);
    expect(await scoreCandidateForJob(job.id, crypto.randomUUID())).toMatchObject({ score: 0, matched: [] });
  });
});
