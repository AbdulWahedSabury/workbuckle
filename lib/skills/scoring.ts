// The skill match formula, shared by the SQL ranking (lib/skills/matching.ts) and the
// per-candidate breakdown, so both always agree. Pure; no database access.
//
//   weight(job skill)   = importance (1..5) × 2 if required, × 1 if optional
//   credit(job skill)   = weight × proficiency factor, or 0 when the person lacks the skill
//   score               = 100 × Σ credit / Σ weight, rounded (0 when the job lists no skills)
//
// Years of experience are stored and shown but not scored yet: CV-derived years are too
// unreliable to rank on. Change the factors here only; the SQL is generated from them.
import type { SkillProficiency } from '@/schemas/SkillSchemas';

export const PROFICIENCY_FACTOR: Record<SkillProficiency, number> = {
  beginner: 0.5,
  intermediate: 0.75,
  advanced: 0.9,
  expert: 1,
};

/** For a skill the person has but whose level nobody recorded. */
export const UNKNOWN_PROFICIENCY_FACTOR = 0.75;

export const REQUIRED_MULTIPLIER = 2;

export function skillWeight(importance: number, isRequired: boolean): number {
  return importance * (isRequired ? REQUIRED_MULTIPLIER : 1);
}

export function proficiencyFactor(proficiency: string | null): number {
  return (proficiency && PROFICIENCY_FACTOR[proficiency as SkillProficiency]) || UNKNOWN_PROFICIENCY_FACTOR;
}

export type ScoredJobSkill = { importance: number; isRequired: boolean; proficiency: string | null; has: boolean };

/** 0..1 before rounding; the ranking orders on this. */
export function matchRatio(skills: readonly ScoredJobSkill[]): number {
  let total = 0;
  let credit = 0;
  for (const s of skills) {
    const weight = skillWeight(s.importance, s.isRequired);
    total += weight;
    if (s.has) credit += weight * proficiencyFactor(s.proficiency);
  }
  return total ? credit / total : 0;
}

export const toPercent = (ratio: number) => Math.round(ratio * 100);
