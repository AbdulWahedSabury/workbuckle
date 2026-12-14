import { describe, expect, it } from 'vitest';
import { isValidScore, requiredExperienceYears, scoreCandidateJob, type MatchInput } from '@/lib/ai-matching/scoring';

const base: MatchInput = {
  cosineSimilarity: 0.8,
  candidateSkills: [{ skillId: 'cook', proficiency: 'expert', yearsExperience: 3 }],
  jobSkills: [
    { skillId: 'cook', name: 'Cooking', isRequired: true, importance: 3, has: false, proficiency: null },
    { skillId: 'wine', name: 'Wine service', isRequired: false, importance: 3, has: false, proficiency: null },
  ],
  candidateYearsOfExperience: 2,
  candidatePositionIds: ['chef'],
  candidatePositionNames: ['Chef'],
  candidateExperienceTitles: ['Chef de Partie'],
  jobPositionId: 'chef',
  jobPositionName: 'Chef',
  jobCategoryName: 'Culinary',
  jobExperience: '1+ year in a hotel kitchen',
};

describe('candidate/job composite scoring', () => {
  it('combines semantic, required and optional skills, experience, position, and category signals', () => {
    const result = scoreCandidateJob(base);
    expect(result.semanticScore).toBe(80);
    expect(result.skillScore).toBe(67); // required weight is twice an optional skill
    expect(result.experienceScore).toBe(100);
    expect(result.overallScore).toBeGreaterThan(70);
    expect(result.overallScore).toBeLessThanOrEqual(100);
    expect(result.explanation).toMatchObject({
      skills: { matchedRequired: ['Cooking'], missingOptional: ['Wine service'] },
      relevance: { positionScore: 100 },
      decisionUse: 'review_aid_only_human_review_required',
    });
  });

  it('uses neutral scores and labels missing or unstructured evidence', () => {
    const result = scoreCandidateJob({
      ...base,
      jobSkills: [],
      candidateYearsOfExperience: null,
      candidatePositionIds: [],
      candidatePositionNames: [],
      candidateExperienceTitles: [],
      jobExperience: 'Relevant experience preferred',
      jobPositionId: 'not-held',
    });
    expect(result.skillScore).toBe(50);
    expect(result.experienceScore).toBe(50);
    expect(result.explanation).toMatchObject({
      skills: { status: 'no_job_skills_defined_neutral_score' },
      experience: { evidence: 'job_requirement_not_machine_readable' },
      availability: {
        location: 'not_scored_candidate_location_preference_not_structured',
        workArrangement: 'not_scored_candidate_preference_and_job_arrangement_not_structured',
      },
    });
  });

  it('parses only explicit minimum years and validates score bounds', () => {
    expect(requiredExperienceYears('3+ years in hospitality')).toBe(3);
    expect(requiredExperienceYears('No experience needed')).toBe(0);
    expect(requiredExperienceYears('Certification preferred')).toBeNull();
    expect(isValidScore(0)).toBe(true);
    expect(isValidScore(100)).toBe(true);
    expect(isValidScore(101)).toBe(false);
    expect(isValidScore(42.5)).toBe(false);
  });
});
