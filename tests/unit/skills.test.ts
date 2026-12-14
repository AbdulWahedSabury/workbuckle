// Skills taxonomy: the pure parts (normalization, slugs, scoring, input schemas).
import { describe, expect, it } from 'vitest';
import { normalizeSkillName, skillSlug, uniqueNormalized } from '@/lib/skills/normalize';
import { matchRatio, proficiencyFactor, skillWeight, toPercent, UNKNOWN_PROFICIENCY_FACTOR } from '@/lib/skills/scoring';
import { candidateSkillSchema, jobSkillSchema, skillSchema, SKILL_TRANSLATION_LOCALES } from '@/schemas/SkillSchemas';

const uuid = '00000000-0000-4000-8000-000000000001';

describe('normalizeSkillName', () => {
  it('folds case, surrounding and inner whitespace', () => {
    expect(normalizeSkillName('  Microsoft   Excel ')).toBe('microsoft excel');
    expect(normalizeSkillName('EXCEL')).toBe(normalizeSkillName('excel'));
    expect(normalizeSkillName('Food\tSafety\n')).toBe('food safety');
  });

  it('folds full-width and compatibility characters (NFKC)', () => {
    expect(normalizeSkillName('Ｅｘｃｅｌ')).toBe('excel');
  });

  it('keeps punctuation, so C, C++ and C# stay distinct', () => {
    const keys = ['C', 'C++', 'C#'].map(normalizeSkillName);
    expect(new Set(keys).size).toBe(3);
  });

  it('handles Greek', () => {
    expect(normalizeSkillName(' Μαγειρική ')).toBe('μαγειρική');
  });

  it('uniqueNormalized drops blanks and duplicates, keeping first-seen order', () => {
    expect(uniqueNormalized(['Excel', ' excel', '', '  ', 'Word', 'EXCEL'])).toEqual(['excel', 'word']);
  });
});

describe('skillSlug', () => {
  it('slugifies Latin names and refuses names with no Latin letters or digits', () => {
    expect(skillSlug('Food Safety (HACCP)')).toBe('food-safety-haccp');
    expect(skillSlug('Μαγειρική')).toBeNull();
    expect(skillSlug('C++')).toBe('c');
  });
});

describe('scoring', () => {
  it('weights required skills double', () => {
    expect(skillWeight(3, true)).toBe(6);
    expect(skillWeight(3, false)).toBe(3);
  });

  it('uses the unknown factor for a missing or unrecognised level', () => {
    expect(proficiencyFactor(null)).toBe(UNKNOWN_PROFICIENCY_FACTOR);
    expect(proficiencyFactor('guru')).toBe(UNKNOWN_PROFICIENCY_FACTOR);
    expect(proficiencyFactor('expert')).toBe(1);
  });

  it('is 0 with no skills, 100 with every skill at expert, partial otherwise', () => {
    expect(matchRatio([])).toBe(0);
    const all = [
      { importance: 5, isRequired: true, proficiency: 'expert', has: true },
      { importance: 1, isRequired: false, proficiency: 'expert', has: true },
    ];
    expect(toPercent(matchRatio(all))).toBe(100);
    // weights 10 and 1; has only the optional one at expert → 1 / 11.
    const partial = all.map((s, i) => ({ ...s, has: i === 1 }));
    expect(toPercent(matchRatio(partial))).toBe(9);
  });
});

describe('input schemas', () => {
  it('skill: trims, defaults category, rejects bad slugs and unknown categories', () => {
    expect(skillSchema.parse({ name: '  Excel ' })).toEqual({ name: 'Excel', category: 'other' });
    expect(skillSchema.safeParse({ name: 'Excel', slug: 'Not A Slug' }).success).toBe(false);
    expect(skillSchema.safeParse({ name: 'Excel', category: 'magic' }).success).toBe(false);
    expect(skillSchema.safeParse({ name: '   ' }).success).toBe(false);
  });

  it('candidate skill: proficiency, years (0 to 60, one decimal) and source are checked', () => {
    const base = { candidateId: uuid, skillId: uuid };
    expect(candidateSkillSchema.parse(base)).toEqual({ ...base, proficiency: null, yearsExperience: null, source: 'admin' });
    expect(candidateSkillSchema.safeParse({ ...base, yearsExperience: 2.5 }).success).toBe(true);
    expect(candidateSkillSchema.safeParse({ ...base, yearsExperience: 2.55 }).success).toBe(false);
    expect(candidateSkillSchema.safeParse({ ...base, yearsExperience: 61 }).success).toBe(false);
    expect(candidateSkillSchema.safeParse({ ...base, proficiency: 'guru' }).success).toBe(false);
    // CV skills are never stored as such: only confirmed ones.
    expect(candidateSkillSchema.safeParse({ ...base, source: 'cv' }).success).toBe(false);
  });

  it('job skill: importance 1 to 5, required by default', () => {
    const base = { jobId: uuid, skillId: uuid };
    expect(jobSkillSchema.parse(base)).toEqual({ ...base, isRequired: true, importance: 3 });
    expect(jobSkillSchema.safeParse({ ...base, importance: 0 }).success).toBe(false);
    expect(jobSkillSchema.safeParse({ ...base, importance: 6 }).success).toBe(false);
  });

  it('translations cover every site locale but the default', () => {
    expect(SKILL_TRANSLATION_LOCALES).toEqual(['el']);
  });
});
