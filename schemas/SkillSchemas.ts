import { z } from 'zod';
import { defaultLocale, locales, type Locale } from '@/types/locale';

/** Mirrors CHECK skills_category_check (prisma/CONSTRAINTS.md). Change both together. */
export const SKILL_CATEGORIES = ['technical', 'soft', 'tool', 'language', 'certification', 'other'] as const;
export type SkillCategory = (typeof SKILL_CATEGORIES)[number];

/** Mirrors CHECK candidate_skills_proficiency_check. Ordered lowest to highest. */
export const SKILL_PROFICIENCIES = ['beginner', 'intermediate', 'advanced', 'expert'] as const;
export type SkillProficiency = (typeof SKILL_PROFICIENCIES)[number];

/** Mirrors CHECK candidate_skills_source_check. */
export const CANDIDATE_SKILL_SOURCES = ['admin', 'cv_confirmed'] as const;
export type CandidateSkillSource = (typeof CANDIDATE_SKILL_SOURCES)[number];

/** Locales a skill label may be stored in: every site locale but the default, which lives on the skills row. */
export const SKILL_TRANSLATION_LOCALES = locales.filter((l) => l !== defaultLocale) as [
  Exclude<Locale, typeof defaultLocale>,
  ...Exclude<Locale, typeof defaultLocale>[],
];

const uuid = z.string().uuid();
const skillName = z.string().trim().min(1, 'Enter a name.').max(100);

export const skillSchema = z.object({
  name: skillName,
  slug: z
    .string()
    .trim()
    .max(140)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lower-case letters, numbers and hyphens.')
    .optional(),
  category: z.enum(SKILL_CATEGORIES).default('other'),
});
export type SkillInput = z.input<typeof skillSchema>;

export const skillAliasSchema = z.object({ skillId: uuid, alias: skillName });

export const skillTranslationSchema = z.object({
  skillId: uuid,
  locale: z.enum(SKILL_TRANSLATION_LOCALES),
  name: skillName,
});

export const candidateSkillSchema = z.object({
  candidateId: uuid,
  skillId: uuid,
  proficiency: z.enum(SKILL_PROFICIENCIES).nullable().default(null),
  // Numeric(3,1): one decimal place, 0 to 60.
  yearsExperience: z
    .number()
    .min(0)
    .max(60)
    .refine((n) => Number.isInteger(n * 10), 'Use at most one decimal place.')
    .nullable()
    .default(null),
  source: z.enum(CANDIDATE_SKILL_SOURCES).default('admin'),
});
export type CandidateSkillInput = z.input<typeof candidateSkillSchema>;

export const jobSkillSchema = z.object({
  jobId: uuid,
  skillId: uuid,
  isRequired: z.boolean().default(true),
  importance: z.number().int().min(1).max(5).default(3),
});
export type JobSkillInput = z.input<typeof jobSkillSchema>;

export const skillSearchSchema = z.object({
  q: z.string().trim().max(100).default(''),
  locale: z.enum(locales).optional(),
  category: z.enum(SKILL_CATEGORIES).optional(),
  limit: z.number().int().min(1).max(50).default(20),
});
export type SkillSearchInput = z.input<typeof skillSearchSchema>;
