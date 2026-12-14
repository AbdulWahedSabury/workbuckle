import { matchRatio, toPercent, type ScoredJobSkill } from '@/lib/skills/scoring';

export const AI_MATCHING_MODEL_VERSION = 'weighted-v1';
export const AI_MATCHING_WEIGHTS = { semantic: 0.35, skills: 0.35, experience: 0.15, relevance: 0.15 } as const;

export type MatchSkill = ScoredJobSkill & { skillId: string; name: string };
export type MatchInput = {
  cosineSimilarity: number;
  candidateSkills: { skillId: string; proficiency: string | null; yearsExperience: number | null }[];
  jobSkills: MatchSkill[];
  candidateYearsOfExperience: number | null;
  candidatePositionIds: string[];
  candidatePositionNames: string[];
  candidateExperienceTitles: string[];
  jobPositionId: string | null;
  jobPositionName: string | null;
  jobCategoryName: string | null;
  jobExperience: string;
};

export type MatchScore = {
  overallScore: number;
  skillScore: number;
  experienceScore: number;
  semanticScore: number;
  explanation: Record<string, unknown>;
};

const clampScore = (value: number): number => Math.min(100, Math.max(0, Math.round(Number.isFinite(value) ? value : 0)));
const tokens = (value: string): Set<string> => new Set(value.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

function lexicalSimilarity(left: string, right: string): number {
  const a = tokens(left);
  const b = tokens(right);
  if (!a.size || !b.size) return 50;
  const intersection = [...a].filter((token) => b.has(token)).length;
  return clampScore((intersection / new Set([...a, ...b]).size) * 100);
}

export function requiredExperienceYears(value: string): number | null {
  if (/\b(no|zero)\s+(prior\s+)?experience\b/i.test(value)) return 0;
  const match = value.match(/(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\b/i);
  return match ? Number(match[1]) : null;
}

export function scoreCandidateJob(input: MatchInput): MatchScore {
  const skillsById = new Map(input.candidateSkills.map((skill) => [skill.skillId, skill]));
  const scoredSkills = input.jobSkills.map((jobSkill) => {
    const candidateSkill = skillsById.get(jobSkill.skillId);
    return { ...jobSkill, has: Boolean(candidateSkill), proficiency: candidateSkill?.proficiency ?? null };
  });
  const skillsDefined = scoredSkills.length > 0;
  const skillScore = skillsDefined ? toPercent(matchRatio(scoredSkills)) : 50;
  const matchedRequired = scoredSkills.filter((skill) => skill.isRequired && skill.has).map((skill) => skill.name);
  const missingRequired = scoredSkills.filter((skill) => skill.isRequired && !skill.has).map((skill) => skill.name);
  const matchedOptional = scoredSkills.filter((skill) => !skill.isRequired && skill.has).map((skill) => skill.name);
  const missingOptional = scoredSkills.filter((skill) => !skill.isRequired && !skill.has).map((skill) => skill.name);

  const requiredYears = requiredExperienceYears(input.jobExperience);
  const skillYears = input.jobSkills
    .map((skill) => skillsById.get(skill.skillId)?.yearsExperience ?? null)
    .filter((years): years is number => years !== null);
  const profileYears = input.candidateYearsOfExperience;
  const candidateYears = profileYears ?? (skillYears.length ? Math.max(...skillYears) : null);
  let experienceScore = 50;
  let experienceEvidence: string;
  if (requiredYears === 0) {
    experienceScore = 100;
    experienceEvidence = 'job_has_no_minimum_years_requirement';
  } else if (requiredYears === null) {
    experienceEvidence = 'job_requirement_not_machine_readable';
  } else if (candidateYears === null) {
    experienceEvidence = 'candidate_years_not_available';
  } else {
    experienceScore = clampScore((candidateYears / requiredYears) * 100);
    experienceEvidence = profileYears !== null ? 'anonymized_cv_profile_estimate' : 'confirmed_relevant_skill_years';
  }

  const positionScore = input.jobPositionId
    ? input.candidatePositionIds.includes(input.jobPositionId)
      ? 100
      : input.jobPositionName && input.candidatePositionNames.length
        ? Math.max(...input.candidatePositionNames.map((name) => lexicalSimilarity(name, input.jobPositionName!)))
        : 50
    : 50;
  const categoryScore = input.jobCategoryName && input.candidateExperienceTitles.length
    ? Math.max(...input.candidateExperienceTitles.map((title) => lexicalSimilarity(title, input.jobCategoryName!)))
    : 50;
  const relevanceScore = clampScore(positionScore * 0.65 + categoryScore * 0.35);
  const semanticScore = clampScore(input.cosineSimilarity * 100);
  const overallScore = clampScore(
    semanticScore * AI_MATCHING_WEIGHTS.semantic + skillScore * AI_MATCHING_WEIGHTS.skills +
      experienceScore * AI_MATCHING_WEIGHTS.experience + relevanceScore * AI_MATCHING_WEIGHTS.relevance,
  );

  return {
    overallScore,
    skillScore,
    experienceScore,
    semanticScore,
    explanation: {
      methodology: AI_MATCHING_MODEL_VERSION,
      weights: AI_MATCHING_WEIGHTS,
      skills: {
        status: skillsDefined ? 'scored' : 'no_job_skills_defined_neutral_score',
        matchedRequired,
        missingRequired,
        matchedOptional,
        missingOptional,
      },
      experience: { requiredYears, candidateYears, evidence: experienceEvidence, score: experienceScore },
      relevance: { positionScore, categoryScore, score: relevanceScore },
      semantic: { cosineSimilarity: input.cosineSimilarity, score: semanticScore },
      availability: {
        location: 'not_scored_candidate_location_preference_not_structured',
        workArrangement: 'not_scored_candidate_preference_and_job_arrangement_not_structured',
      },
      decisionUse: 'review_aid_only_human_review_required',
    },
  };
}

export function isValidScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}
